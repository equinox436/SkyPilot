//! WebSocket channel: `GET /api/v1/ws?token=<access jwt>`.
//!
//! Browsers cannot set headers on a WebSocket handshake, so the access token
//! travels as a query parameter and is validated before the upgrade happens —
//! an invalid token gets a plain 401, never a socket.

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{FromRef, FromRequestParts, State};
use axum::http::request::Parts;
use axum::response::{IntoResponse, Response};
use futures_util::{SinkExt, StreamExt};
use serde_json::json;
use tokio::sync::broadcast;
use uuid::Uuid;

use crate::auth::{decode_token, ACCESS_TYPE};
use crate::error::ApiError;
use crate::events::Envelope;
use crate::state::AppState;

/// Authenticated WebSocket caller.
///
/// Extracted *before* `WebSocketUpgrade` on purpose: a bad token must produce a
/// plain 401 instead of a half-open socket. The token comes from the query
/// string because browsers cannot set headers on a handshake.
pub struct WsUser(pub Uuid);

impl<S> FromRequestParts<S> for WsUser
where
    S: Send + Sync,
    AppState: FromRef<S>,
{
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let app_state = AppState::from_ref(state);

        let token = parts
            .uri
            .query()
            .unwrap_or_default()
            .split('&')
            .find_map(|pair| {
                let (key, value) = pair.split_once('=')?;
                (key == "token" && !value.is_empty()).then(|| value.to_string())
            })
            .ok_or_else(|| ApiError::Unauthorized("missing access token".into()))?;

        let claims = decode_token(&app_state.config.jwt_secret, &token, ACCESS_TYPE)?;
        Ok(WsUser(claims.sub))
    }
}

/// Authenticates the caller and hands the socket to [`serve`].
pub async fn connect(
    State(state): State<AppState>,
    WsUser(user_id): WsUser,
    upgrade: WebSocketUpgrade,
) -> Response {
    let events = state.events.subscribe();

    tracing::debug!(user_id = %user_id, "websocket connected");
    upgrade
        .on_upgrade(move |socket| serve(socket, events, user_id))
        .into_response()
}

/// Forwards this user's events until the client goes away.
async fn serve(socket: WebSocket, mut events: broadcast::Receiver<Envelope>, user_id: Uuid) {
    let (mut sink, mut stream) = socket.split();

    // Greeting so the client knows the socket is live and authenticated.
    let hello = json!({
        "kind": "hello",
        "data": { "user_id": user_id, "server_time": chrono::Utc::now() },
    });
    if sink
        .send(Message::Text(hello.to_string().into()))
        .await
        .is_err()
    {
        return;
    }

    loop {
        tokio::select! {
            // Client traffic: keep-alives and an orderly close.
            incoming = stream.next() => match incoming {
                Some(Ok(Message::Text(text))) => {
                    if text.contains("ping")
                        && sink.send(Message::Text("{\"kind\":\"pong\"}".into())).await.is_err()
                    {
                        break;
                    }
                }
                Some(Ok(Message::Ping(payload))) => {
                    if sink.send(Message::Pong(payload)).await.is_err() {
                        break;
                    }
                }
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                _ => {}
            },

            // Server traffic: only this user's events are forwarded.
            event = events.recv() => match event {
                Ok(envelope) if envelope.user_id == user_id => {
                    let text = match serde_json::to_string(&envelope) {
                        Ok(text) => text,
                        Err(_) => continue,
                    };
                    if sink.send(Message::Text(text.into())).await.is_err() {
                        break;
                    }
                }
                Ok(_) => {}
                // The bus outpaced this reader; it can keep up from here.
                Err(broadcast::error::RecvError::Lagged(_)) => {}
                Err(broadcast::error::RecvError::Closed) => break,
            },
        }
    }

    tracing::debug!(user_id = %user_id, "websocket closed");
}
