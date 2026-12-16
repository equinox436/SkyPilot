use axum::routing::get;
use axum::Router;

use crate::state::AppState;

pub mod auth;
pub mod health;
pub mod users;

/// All HTTP routes. Unversioned probes live at the root, product API under
/// `/api/v1`.
pub fn router() -> Router<AppState> {
    let api = Router::new()
        .route("/status", get(health::status))
        .nest("/auth", auth::router())
        .nest("/users", users::router());

    Router::new()
        .route("/health", get(health::health))
        .nest("/api/v1", api)
        .fallback(health::not_found)
}
