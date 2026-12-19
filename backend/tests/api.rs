//! Integration tests for Phase 1-2 routes.
//!
//! Requires a running PostgreSQL and `DATABASE_URL` pointing at it
//! (`docker compose up -d postgres` from the repository root).
//! Each test uses unique emails so tests can run in parallel.

use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;
use uuid::Uuid;

use skypilot_backend::{build_router, run_migrations, AppState, Config};

async fn test_app() -> axum::Router {
    // The default test config keeps rotation strict (grace 0) so replay is
    // rejected immediately; tests that want a window use `test_app_with`.
    test_app_with(|_| {}).await
}

async fn test_app_with(configure: impl FnOnce(&mut Config)) -> axum::Router {
    app_and_state_with(configure).await.0
}

/// A few tests need the state itself — the workflow scheduler is driven
/// through it rather than through HTTP.
async fn app_and_state() -> (axum::Router, AppState) {
    app_and_state_with(|_| {}).await
}

async fn app_and_state_with(configure: impl FnOnce(&mut Config)) -> (axum::Router, AppState) {
    let url = std::env::var("DATABASE_URL").expect("set DATABASE_URL to run integration tests");
    let pool = sqlx::postgres::PgPoolOptions::new()
        .max_connections(2)
        .connect(&url)
        .await
        .expect("connect to test database");
    run_migrations(&pool).await.expect("run migrations");

    // Earlier runs leave queued tasks behind. The worker test drains the
    // queue, so clear anything stale (never a task created by a test that is
    // running right now).
    sqlx::query(
        "DELETE FROM tasks WHERE status = 'queued' AND created_at < now() - interval '1 hour'",
    )
    .execute(&pool)
    .await
    .expect("clean stale queued tasks");

    // A scheduled workflow left behind by an earlier run would fire on the dev
    // server hours later and queue tasks for accounts that only ever existed
    // inside a test. Test accounts are always `<prefix>-<32 hex>@example.com`,
    // so this never touches a workflow somebody actually owns; the age guard
    // keeps it from deleting work a concurrently running test just created.
    sqlx::query(
        "DELETE FROM workflows w USING users u \
 WHERE w.user_id = u.id \
           AND w.created_at < now() - interval '1 hour' \
           AND u.email ~ '(?i)^[a-z0-9-]+-[0-9a-f]{32}@example\\.com$'",
    )
    .execute(&pool)
    .await
    .expect("clean stale test workflows");

    let mut config = Config {
        database_url: url,
        jwt_secret: "integration-test-secret-that-is-32-chars".into(),
        access_ttl_secs: 300,
        refresh_ttl_secs: 86_400,
        bind_addr: "127.0.0.1:0".into(),
        cors_allow_origin: "*".into(),
        worker_token: "test-worker-token".into(),
        refresh_grace_secs: 0,
    };
    configure(&mut config);
    let state = AppState::from_pool(pool, config);
    (build_router(state.clone()), state)
}

fn unique_email(prefix: &str) -> String {
    format!("{prefix}-{}@example.com", Uuid::new_v4().simple())
}

async fn send(app: &axum::Router, req: Request<Body>) -> (StatusCode, Value) {
    let res = app.clone().oneshot(req).await.expect("request succeeds");
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let value = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap_or_else(|err| {
            panic!(
                "response is valid JSON ({status}): {err} body: {:?}",
                String::from_utf8_lossy(&bytes)
            )
        })
    };
    (status, value)
}

/// Sends a request and returns only the status. Used where the body is not
/// JSON — a WebSocket upgrade responds with `101 Switching Protocols`.
async fn send_status(app: &axum::Router, req: Request<Body>) -> StatusCode {
    app.clone()
        .oneshot(req)
        .await
        .expect("request succeeds")
        .status()
}

async fn post_json(app: &axum::Router, path: &str, body: Value) -> (StatusCode, Value) {
    let req = Request::builder()
        .method("POST")
        .uri(path)
        .header("content-type", "application/json")
        .body(Body::from(body.to_string()))
        .unwrap();
    send(app, req).await
}

async fn get(app: &axum::Router, path: &str, bearer: Option<&str>) -> (StatusCode, Value) {
    let mut builder = Request::builder().method("GET").uri(path);
    if let Some(token) = bearer {
        builder = builder.header("authorization", format!("Bearer {token}"));
    }
    send(app, builder.body(Body::empty()).unwrap()).await
}

// ---------------------------------------------------------------- health ----

#[tokio::test]
async fn health_route_is_public() {
    let app = test_app().await;
    let (status, body) = get(&app, "/health", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["status"], "ok");
}

#[tokio::test]
async fn status_route_reaches_the_database() {
    let app = test_app().await;
    let (status, body) = get(&app, "/api/v1/status", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["database"], "connected");
}

// ------------------------------------------------------------- register ----

#[tokio::test]
async fn register_returns_tokens_and_user() {
    let app = test_app().await;
    let email = unique_email("register");
    let (status, body) = post_json(
        &app,
        "/api/v1/auth/register",
        json!({ "email": email, "password": "correct-horse-battery" }),
    )
    .await;

    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(body["user"]["email"], email);
    assert_eq!(body["token_type"], "Bearer");
    assert!(body["access_token"].as_str().unwrap().len() > 20);
    assert!(body["refresh_token"].as_str().unwrap().len() > 20);
}

#[tokio::test]
async fn register_rejects_weak_password_and_bad_email() {
    let app = test_app().await;

    let (status, _) = post_json(
        &app,
        "/api/v1/auth/register",
        json!({ "email": unique_email("weak"), "password": "short" }),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let (status, _) = post_json(
        &app,
        "/api/v1/auth/register",
        json!({ "email": "not-an-email", "password": "correct-horse-battery" }),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn register_conflicts_on_duplicate_email() {
    let app = test_app().await;
    let email = unique_email("dup");
    let creds = json!({ "email": email, "password": "correct-horse-battery" });

    let (first, _) = post_json(&app, "/api/v1/auth/register", creds.clone()).await;
    assert_eq!(first, StatusCode::CREATED);

    let (second, body) = post_json(&app, "/api/v1/auth/register", creds).await;
    assert_eq!(second, StatusCode::CONFLICT);
    assert!(body["error"]
        .as_str()
        .unwrap()
        .contains("already registered"));
}

// ----------------------------------------------------------------- login ----

#[tokio::test]
async fn login_with_wrong_password_is_unauthorized() {
    let app = test_app().await;
    let email = unique_email("badlogin");
    let (status, _) = post_json(
        &app,
        "/api/v1/auth/register",
        json!({ "email": email, "password": "correct-horse-battery" }),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let (status, body) = post_json(
        &app,
        "/api/v1/auth/login",
        json!({ "email": email, "password": "wrong-password-123" }),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert!(body["error"]
        .as_str()
        .unwrap()
        .contains("invalid email or password"));
}

#[tokio::test]
async fn login_rate_limits_repeated_attempts() {
    let app = test_app().await;
    let email = unique_email("ratelimit");
    let creds = json!({ "email": email, "password": "correct-horse-battery" });
    post_json(&app, "/api/v1/auth/register", creds.clone()).await;

    let mut saw_rate_limit = false;
    for _ in 0..12 {
        let (status, _) = post_json(&app, "/api/v1/auth/login", creds.clone()).await;
        if status == StatusCode::TOO_MANY_REQUESTS {
            saw_rate_limit = true;
            break;
        }
    }
    assert!(saw_rate_limit, "expected 429 after repeated login attempts");
}

// ------------------------------------------------------ protected routes ----

#[tokio::test]
async fn protected_route_rejects_missing_and_bad_tokens() {
    let app = test_app().await;

    let (status, _) = get(&app, "/api/v1/users/me", None).await;
    assert_eq!(
        status,
        StatusCode::UNAUTHORIZED,
        "no token must be rejected"
    );

    let (status, _) = get(&app, "/api/v1/users/me", Some("garbage.token.here")).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED, "invalid token rejected");
}

#[tokio::test]
async fn protected_route_returns_the_signed_in_user() {
    let app = test_app().await;
    let email = unique_email("me");
    let (status, body) = post_json(
        &app,
        "/api/v1/auth/register",
        json!({ "email": email, "password": "correct-horse-battery" }),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let access = body["access_token"].as_str().unwrap();
    let (status, me) = get(&app, "/api/v1/users/me", Some(access)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(me["email"], email);

    // A refresh token is not an access token.
    let refresh = body["refresh_token"].as_str().unwrap();
    let (status, _) = get(&app, "/api/v1/users/me", Some(refresh)).await;
    assert_eq!(
        status,
        StatusCode::UNAUTHORIZED,
        "refresh token rejected as access"
    );
}

// --------------------------------------------------------------- refresh ----

#[tokio::test]
async fn refresh_rotates_and_invalidates_the_old_token() {
    let app = test_app().await;
    let email = unique_email("refresh");
    let (status, body) = post_json(
        &app,
        "/api/v1/auth/register",
        json!({ "email": email, "password": "correct-horse-battery" }),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let old_refresh = body["refresh_token"].as_str().unwrap().to_string();

    let (status, rotated) = post_json(
        &app,
        "/api/v1/auth/refresh",
        json!({ "refresh_token": old_refresh }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let new_refresh = rotated["refresh_token"].as_str().unwrap().to_string();
    assert_ne!(new_refresh, old_refresh, "refresh must rotate the token");

    // The consumed token can no longer be replayed.
    let (status, _) = post_json(
        &app,
        "/api/v1/auth/refresh",
        json!({ "refresh_token": old_refresh }),
    )
    .await;
    assert_eq!(
        status,
        StatusCode::UNAUTHORIZED,
        "old refresh token revoked"
    );

    // The rotated token still works.
    let (status, _) = post_json(
        &app,
        "/api/v1/auth/refresh",
        json!({ "refresh_token": new_refresh }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
}

#[tokio::test]
async fn a_lost_refresh_response_can_be_retried_inside_the_window() {
    // The connection can drop after the server has rotated the token but
    // before the client receives the reply. Retrying the same token must
    // still work, or a network blip signs the user out on the next reload.
    let app = test_app_with(|config| config.refresh_grace_secs = 300).await;
    let email = unique_email("grace");
    let (status, body) = post_json(
        &app,
        "/api/v1/auth/register",
        json!({ "email": email, "password": "correct-horse-battery" }),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let refresh = body["refresh_token"].as_str().unwrap().to_string();

    let (status, _) = post_json(
        &app,
        "/api/v1/auth/refresh",
        json!({ "refresh_token": refresh }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    // The reply never arrived, so the client presents the same token again.
    let (status, retried) = post_json(
        &app,
        "/api/v1/auth/refresh",
        json!({ "refresh_token": refresh }),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "retry inside the window succeeds");
    assert_ne!(
        retried["refresh_token"].as_str().unwrap(),
        refresh,
        "each retry still rotates"
    );
}

#[tokio::test]
async fn the_grace_window_eventually_closes() {
    let app = test_app_with(|config| config.refresh_grace_secs = 1).await;
    let email = unique_email("grace-close");
    let (status, body) = post_json(
        &app,
        "/api/v1/auth/register",
        json!({ "email": email, "password": "correct-horse-battery" }),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let refresh = body["refresh_token"].as_str().unwrap().to_string();

    let (status, _) = post_json(
        &app,
        "/api/v1/auth/refresh",
        json!({ "refresh_token": refresh }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    tokio::time::sleep(std::time::Duration::from_millis(1100)).await;

    let (status, _) = post_json(
        &app,
        "/api/v1/auth/refresh",
        json!({ "refresh_token": refresh }),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED, "window has closed");
}

#[tokio::test]
async fn logout_revokes_the_refresh_token() {
    let app = test_app().await;
    let email = unique_email("logout");
    let (status, body) = post_json(
        &app,
        "/api/v1/auth/register",
        json!({ "email": email, "password": "correct-horse-battery" }),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let refresh = body["refresh_token"].as_str().unwrap().to_string();

    let (status, _) = post_json(
        &app,
        "/api/v1/auth/logout",
        json!({ "refresh_token": refresh.clone() }),
    )
    .await;
    assert_eq!(status, StatusCode::NO_CONTENT);

    let (status, _) = post_json(
        &app,
        "/api/v1/auth/refresh",
        json!({ "refresh_token": refresh }),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED, "logged out token is dead");
}

// ------------------------------------------------------------- resources ----

async fn signed_in(app: &axum::Router, prefix: &str) -> (String, String) {
    let email = unique_email(prefix);
    let (_, body) = post_json(
        app,
        "/api/v1/auth/register",
        json!({ "email": email, "password": "correct-horse-battery" }),
    )
    .await;
    let token = body["access_token"].as_str().unwrap().to_string();
    (email, token)
}

async fn authed(
    app: &axum::Router,
    token: &str,
    method: &str,
    path: &str,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let builder = Request::builder()
        .method(method)
        .uri(path)
        .header("authorization", format!("Bearer {token}"))
        .header("content-type", "application/json");
    let req = match body {
        Some(b) => builder.body(Body::from(b.to_string())).unwrap(),
        None => builder.body(Body::empty()).unwrap(),
    };
    send(app, req).await
}

#[tokio::test]
async fn agent_crud_roundtrip() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "agents").await;

    let (status, created) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/agents",
        Some(json!({
            "name": "Research Agent",
            "role": "Research",
            "instructions": "Find primary sources.",
            "provider": "Gemini API",
            "step_limit": 20,
            "tools": ["web_browsing", "document_writer"]
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{created}");
    let id = created["id"].as_str().unwrap().to_string();
    assert_eq!(created["tools"], json!(["document_writer", "web_browsing"]));

    let (status, list) = authed(&app, &token, "GET", "/api/v1/agents", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(list.as_array().unwrap().len(), 1);

    let (status, updated) = authed(
        &app,
        &token,
        "PATCH",
        &format!("/api/v1/agents/{id}"),
        Some(json!({
            "name": "Senior Research Agent",
            "role": "Research",
            "instructions": "Find primary sources with links.",
            "step_limit": 30,
            "tools": ["web_browsing"]
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{updated}");
    assert_eq!(updated["name"], "Senior Research Agent");
    assert_eq!(updated["step_limit"], 30);
    assert_eq!(updated["tools"], json!(["web_browsing"]));

    let (status, _) = authed(
        &app,
        &token,
        "DELETE",
        &format!("/api/v1/agents/{id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NO_CONTENT);

    let (status, _) = authed(&app, &token, "GET", &format!("/api/v1/agents/{id}"), None).await;
    assert_eq!(status, StatusCode::NOT_FOUND, "deleted agent is gone");
}

#[tokio::test]
async fn agents_are_scoped_to_their_owner() {
    let app = test_app().await;
    let (_, owner) = signed_in(&app, "owner").await;
    let (_, stranger) = signed_in(&app, "stranger").await;

    let (status, created) = authed(
        &app,
        &owner,
        "POST",
        "/api/v1/agents",
        Some(json!({ "name": "Private Agent", "role": "Research" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{created}");
    let id = created["id"].as_str().unwrap();

    // The other user cannot read, update or delete it.
    let (status, _) = authed(
        &app,
        &stranger,
        "GET",
        &format!("/api/v1/agents/{id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND, "no cross-user reads");

    let (status, _) = authed(
        &app,
        &stranger,
        "PATCH",
        &format!("/api/v1/agents/{id}"),
        Some(json!({ "name": "Hijacked", "role": "Research" })),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND, "no cross-user writes");

    let (status, _) = authed(
        &app,
        &stranger,
        "DELETE",
        &format!("/api/v1/agents/{id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND, "no cross-user deletes");

    // And it never appears in their list.
    let (_, list) = authed(&app, &stranger, "GET", "/api/v1/agents", None).await;
    assert_eq!(list.as_array().unwrap().len(), 0);
}

#[tokio::test]
async fn agent_validation_rejects_bad_input() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "validation").await;

    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/agents",
        Some(json!({ "name": "   ", "role": "Research" })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "blank name rejected");

    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/agents",
        Some(json!({ "name": "Agent", "role": "Research", "tools": ["root_shell"] })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "unknown tool rejected");

    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/agents",
        Some(json!({ "name": "Agent", "role": "Research", "step_limit": 0 })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "zero step limit rejected");
}

#[tokio::test]
async fn tasks_and_summary_are_owner_scoped() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "tasks").await;

    let (_, agent) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/agents",
        Some(json!({ "name": "Browser Agent", "role": "Browser" })),
    )
    .await;
    let agent_id = agent["id"].as_str().unwrap();

    let (status, task) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/tasks",
        Some(json!({ "prompt": "Research the latest Rust frameworks", "agent_id": agent_id })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{task}");
    assert_eq!(task["status"], "queued");
    assert_eq!(task["agent"], "Browser Agent");
    let task_id = task["id"].as_str().unwrap().to_string();

    // Rejected inputs.
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/tasks",
        Some(json!({ "prompt": "   " })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "empty prompt rejected");

    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/tasks",
        Some(json!({ "prompt": "x", "agent_id": Uuid::new_v4() })),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND, "foreign agent rejected");

    // Dashboard numbers come from these rows.
    let (status, summary) = authed(&app, &token, "GET", "/api/v1/summary", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(summary["active_agents"], 1);
    assert_eq!(summary["running_tasks"], 0);
    assert_eq!(summary["completed_tasks"], 0);

    let (_, list) = authed(&app, &token, "GET", "/api/v1/tasks", None).await;
    assert_eq!(list.as_array().unwrap().len(), 1);

    // A second user sees none of it.
    let (_, other) = signed_in(&app, "tasks-other").await;
    let (_, other_list) = authed(&app, &other, "GET", "/api/v1/tasks", None).await;
    assert_eq!(other_list.as_array().unwrap().len(), 0);
    let (_, other_summary) = authed(&app, &other, "GET", "/api/v1/summary", None).await;
    assert_eq!(other_summary["active_agents"], 0);

    let (status, _) = authed(
        &app,
        &other,
        "GET",
        &format!("/api/v1/tasks/{task_id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND, "no cross-user task reads");
}

// ------------------------------------------------------------ marketplace ----

#[tokio::test]
async fn marketplace_lists_templates_and_installs_clones_one() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "mkt").await;

    let (status, items) = authed(&app, &token, "GET", "/api/v1/marketplace", None).await;
    assert_eq!(status, StatusCode::OK);
    let arr = items.as_array().unwrap();
    assert!(arr.len() >= 6, "seeded templates are present: {items}");
    assert!(arr.iter().all(|i| i["installed"] == false));
    let slug = arr[0]["slug"].as_str().unwrap().to_string();

    // Installing clones the template into My Agents.
    let (status, agent) = authed(
        &app,
        &token,
        "POST",
        &format!("/api/v1/marketplace/{slug}/install"),
        Some(json!({})),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{agent}");
    assert!(!agent["id"].as_str().unwrap().is_empty());
    assert!(!agent["tools"].as_array().unwrap().is_empty());

    // Second install of the same template is rejected.
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        &format!("/api/v1/marketplace/{slug}/install"),
        Some(json!({})),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT, "one install per user");

    // The state is visible: installed flag flips and the agent shows up.
    let (_, items) = authed(&app, &token, "GET", "/api/v1/marketplace", None).await;
    let mine = items
        .as_array()
        .unwrap()
        .iter()
        .find(|i| i["slug"] == slug)
        .unwrap();
    assert_eq!(mine["installed"], true);

    let (_, agents) = authed(&app, &token, "GET", "/api/v1/agents", None).await;
    assert_eq!(agents.as_array().unwrap().len(), 1);

    // Another user has their own (empty) install state.
    let (_, other) = signed_in(&app, "mkt-other").await;
    let (_, items) = authed(&app, &other, "GET", "/api/v1/marketplace", None).await;
    assert!(items
        .as_array()
        .unwrap()
        .iter()
        .all(|i| i["installed"] == false));
    let (_, agents) = authed(&app, &other, "GET", "/api/v1/agents", None).await;
    assert_eq!(agents.as_array().unwrap().len(), 0);

    // Unknown template is a 404.
    let (status, _) = authed(
        &app,
        &other,
        "POST",
        "/api/v1/marketplace/no-such-template/install",
        Some(json!({})),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

// ----------------------------------------------------------------- memory ----

#[tokio::test]
async fn memory_is_created_listed_and_forgotten_per_user() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "memory").await;

    let (_, agent) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/agents",
        Some(json!({ "name": "Research Agent", "role": "Research" })),
    )
    .await;
    let agent_id = agent["id"].as_str().unwrap();

    let (status, created) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/memory",
        Some(json!({ "content": "Prefers primary sources.", "agent_id": agent_id })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{created}");
    assert_eq!(created["agent"], "Research Agent");
    let id = created["id"].as_str().unwrap().to_string();

    // Blank and oversized content are rejected.
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/memory",
        Some(json!({ "content": "   " })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let (_, list) = authed(&app, &token, "GET", "/api/v1/memory", None).await;
    assert_eq!(list.as_array().unwrap().len(), 1);

    // A second user sees nothing and cannot delete this entry.
    let (_, other) = signed_in(&app, "memory-other").await;
    let (_, list) = authed(&app, &other, "GET", "/api/v1/memory", None).await;
    assert_eq!(list.as_array().unwrap().len(), 0);
    let (status, _) = authed(
        &app,
        &other,
        "DELETE",
        &format!("/api/v1/memory/{id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (status, _) = authed(
        &app,
        &token,
        "DELETE",
        &format!("/api/v1/memory/{id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (_, list) = authed(&app, &token, "GET", "/api/v1/memory", None).await;
    assert_eq!(list.as_array().unwrap().len(), 0);
}

// -------------------------------------------------------------- documents ----

#[tokio::test]
async fn documents_are_owned_readable_and_deletable() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "docs").await;

    let (status, doc) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/documents",
        Some(
            json!({ "title": "rust-frameworks-report.md", "kind": "Markdown",
                     "content": "# Findings\n\nFive frameworks compared." }),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{doc}");
    let id = doc["id"].as_str().unwrap().to_string();
    assert!(
        doc["bytes"].as_i64().unwrap() > 0,
        "size is computed from the content"
    );
    assert_eq!(doc["content"], "# Findings\n\nFive frameworks compared.");

    // Unknown kinds and blank titles are rejected.
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/documents",
        Some(json!({ "title": "x.exe", "kind": "EXE" })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let (_, list) = authed(&app, &token, "GET", "/api/v1/documents", None).await;
    assert_eq!(list.as_array().unwrap().len(), 1);
    // The list view never ships the body.
    assert!(list[0]["content"].is_null());

    let (status, full) = authed(
        &app,
        &token,
        "GET",
        &format!("/api/v1/documents/{id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(full["content"]
        .as_str()
        .unwrap()
        .contains("Five frameworks"));

    // Another user cannot read or delete it.
    let (_, other) = signed_in(&app, "docs-other").await;
    let (status, _) = authed(
        &app,
        &other,
        "GET",
        &format!("/api/v1/documents/{id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, _) = authed(
        &app,
        &other,
        "DELETE",
        &format!("/api/v1/documents/{id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (status, _) = authed(
        &app,
        &token,
        "DELETE",
        &format!("/api/v1/documents/{id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (_, list) = authed(&app, &token, "GET", "/api/v1/documents", None).await;
    assert_eq!(list.as_array().unwrap().len(), 0);
}

// --------------------------------------------------------------- activity ----

#[tokio::test]
async fn activity_records_actions_and_stays_private() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "audit").await;

    // Creating an agent must show up in the audit trail.
    let (_, agent) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/agents",
        Some(json!({ "name": "Audited Agent", "role": "Research" })),
    )
    .await;
    let agent_id = agent["id"].as_str().unwrap();

    let (status, rows) = authed(&app, &token, "GET", "/api/v1/activity", None).await;
    assert_eq!(status, StatusCode::OK);
    let arr = rows.as_array().unwrap();
    let actions: Vec<&str> = arr.iter().map(|r| r["action"].as_str().unwrap()).collect();
    assert!(actions.contains(&"Account created"), "{actions:?}");
    assert!(actions.contains(&"Agent created"), "{actions:?}");

    // The limit parameter is honoured and capped.
    let (status, rows) = authed(&app, &token, "GET", "/api/v1/activity?limit=1", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(rows.as_array().unwrap().len(), 1);

    // Audit rows are per user.
    let (_, other) = signed_in(&app, "audit-other").await;
    let (_, rows) = authed(&app, &other, "GET", "/api/v1/activity", None).await;
    let arr = rows.as_array().unwrap();
    assert!(arr.iter().all(|r| r["action"] == "Account created"));

    // A client may append its own actions — the desktop app logs every screen,
    // mouse and keyboard action here — but rows stay per user and nothing over
    // HTTP can edit or delete one that already exists.
    let (status, created) = authed(
        &app,
        &other,
        "POST",
        "/api/v1/activity",
        Some(json!({ "action": "Clicked", "target": "Desktop (420, 300)" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{created}");
    assert_eq!(created["result"], "recorded");
    assert_eq!(created["actor"], "You");

    // Validation mirrors the table's constraints, so a bad payload is a 400
    // rather than a CHECK violation surfacing as a 500.
    for payload in [
        json!({ "action": "Typed", "target": "x", "result": "whatever" }),
        json!({ "action": "   ", "target": "x" }),
        json!({ "action": "a".repeat(81), "target": "x" }),
    ] {
        let (status, _) = authed(&app, &other, "POST", "/api/v1/activity", Some(payload)).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
    }

    // The other account never sees the appended row.
    let (_, rows) = authed(&app, &token, "GET", "/api/v1/activity", None).await;
    let arr = rows.as_array().unwrap();
    assert!(
        arr.iter().all(|r| r["action"] != "Clicked"),
        "trails stay per user: {arr:?}"
    );

    // Deleting the agent records it too.
    authed(
        &app,
        &token,
        "DELETE",
        &format!("/api/v1/agents/{agent_id}"),
        None,
    )
    .await;
    let (_, rows) = authed(&app, &token, "GET", "/api/v1/activity", None).await;
    let actions: Vec<&str> = rows
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["action"].as_str().unwrap())
        .collect();
    assert!(actions.contains(&"Agent deleted"), "{actions:?}");
}

// -------------------------------------------------------------------- ws ----

#[tokio::test]
async fn websocket_handshake_requires_a_valid_access_token() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "ws").await;

    let upgrade_request = |uri: String| {
        Request::builder()
            .uri(uri)
            .header("connection", "Upgrade")
            .header("upgrade", "websocket")
            .header("sec-websocket-version", "13")
            .header("sec-websocket-key", "dGhlIHNhbXBsZSBub25jZQ==")
            .body(Body::empty())
            .unwrap()
    };

    // No token at all: rejected before the socket is ever upgraded.
    let status = send_status(&app, upgrade_request("/api/v1/ws".into())).await;
    assert_eq!(
        status,
        StatusCode::UNAUTHORIZED,
        "missing token is not an upgrade"
    );

    // Garbage token: plain 401, not a socket.
    let status = send_status(&app, upgrade_request("/api/v1/ws?token=not-a-jwt".into())).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // A valid token passes authentication and reaches the upgrade step. The
    // harness itself has no live connection to switch protocols on, so axum
    // answers 426 here — anything else would mean auth was skipped.
    let status = send_status(&app, upgrade_request(format!("/api/v1/ws?token={token}"))).await;
    assert_eq!(
        status,
        StatusCode::UPGRADE_REQUIRED,
        "valid token gets past auth to the upgrade"
    );
}

// ------------------------------------------------------------- task state ---

#[tokio::test]
async fn task_status_can_be_advanced_and_broadcast() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "worker").await;

    let (_, task) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/tasks",
        Some(json!({ "prompt": "Run the browser checks" })),
    )
    .await;
    let id = task["id"].as_str().unwrap().to_string();
    assert_eq!(task["status"], "queued");

    // The worker marks it running, then finished.
    let (status, updated) = authed(
        &app,
        &token,
        "PATCH",
        &format!("/api/v1/tasks/{id}"),
        Some(json!({ "status": "running" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{updated}");
    assert_eq!(updated["status"], "running");

    let (status, updated) = authed(
        &app,
        &token,
        "PATCH",
        &format!("/api/v1/tasks/{id}"),
        Some(json!({ "status": "completed" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{updated}");
    assert_eq!(updated["status"], "completed");

    // The dashboard counters follow.
    let (_, summary) = authed(&app, &token, "GET", "/api/v1/summary", None).await;
    assert_eq!(summary["completed_tasks"], 1);
    assert_eq!(summary["running_tasks"], 0);

    // Unknown statuses are rejected, not stored.
    let (status, _) = authed(
        &app,
        &token,
        "PATCH",
        &format!("/api/v1/tasks/{id}"),
        Some(json!({ "status": "exploded" })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // And another account cannot touch it.
    let (_, other) = signed_in(&app, "worker-other").await;
    let (status, _) = authed(
        &app,
        &other,
        "PATCH",
        &format!("/api/v1/tasks/{id}"),
        Some(json!({ "status": "failed" })),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // The status change is in the audit trail.
    let (_, rows) = authed(&app, &token, "GET", "/api/v1/activity", None).await;
    let actions: Vec<&str> = rows
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["action"].as_str().unwrap())
        .collect();
    assert!(
        actions.contains(&"Task moved to completed"),
        "audit trail records transitions: {actions:?}"
    );
}

// ------------------------------------------------------- integrations ----

#[tokio::test]
async fn integrations_show_the_catalog_and_who_is_connected() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "integ").await;

    let (status, list) = authed(&app, &token, "GET", "/api/v1/integrations", None).await;
    assert_eq!(status, StatusCode::OK, "{list}");
    let items = list.as_array().unwrap();
    assert_eq!(items.len(), 6, "the seeded catalog is complete");
    assert_eq!(items[0]["id"], "github", "the catalog keeps its order");
    assert!(
        items.iter().all(|i| i["connected"] == false),
        "a fresh account has connected nothing: {list}"
    );

    // Connecting records the account label the card shows.
    let (status, item) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/integrations/github/connect",
        Some(json!({ "account": " sid-dev " })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{item}");
    assert_eq!(item["connected"], true);
    assert_eq!(item["account"], "sid-dev", "the label is trimmed");

    let (_, list) = authed(&app, &token, "GET", "/api/v1/integrations", None).await;
    let github = list
        .as_array()
        .unwrap()
        .iter()
        .find(|i| i["id"] == "github")
        .unwrap();
    assert_eq!(github["connected"], true);
    assert_eq!(github["account"], "sid-dev");

    // Connecting twice is a conflict, not a silent overwrite.
    let (status, err) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/integrations/github/connect",
        Some(json!({ "account": "someone-else" })),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT, "{err}");

    // Disconnecting clears it.
    let (status, _) = authed(&app, &token, "DELETE", "/api/v1/integrations/github", None).await;
    assert_eq!(status, StatusCode::NO_CONTENT);

    let (_, list) = authed(&app, &token, "GET", "/api/v1/integrations", None).await;
    let github = list
        .as_array()
        .unwrap()
        .iter()
        .find(|i| i["id"] == "github")
        .unwrap();
    assert_eq!(github["connected"], false);
    assert!(github["account"].is_null());

    // Disconnecting again has nothing to remove.
    let (status, _) = authed(&app, &token, "DELETE", "/api/v1/integrations/github", None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // Both changes are audited. A `result` outside approved|denied|recorded
    // would be dropped by the activity table's CHECK constraint, so this is
    // the regression test for "the trail went quiet".
    let (_, trail) = authed(&app, &token, "GET", "/api/v1/activity", None).await;
    let actions: Vec<&str> = trail
        .as_array()
        .unwrap()
        .iter()
        .map(|entry| entry["action"].as_str().unwrap_or(""))
        .collect();
    assert!(actions.contains(&"Connected integration"), "{trail}");
    assert!(actions.contains(&"Disconnected integration"), "{trail}");
}

#[tokio::test]
async fn integrations_are_per_account() {
    let app = test_app().await;
    let (_, alice) = signed_in(&app, "integ-a").await;
    let (_, bob) = signed_in(&app, "integ-b").await;

    let (status, _) = authed(
        &app,
        &alice,
        "POST",
        "/api/v1/integrations/slack/connect",
        Some(json!({ "account": "team-alice" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let (_, list) = authed(&app, &bob, "GET", "/api/v1/integrations", None).await;
    let slack = list
        .as_array()
        .unwrap()
        .iter()
        .find(|i| i["id"] == "slack")
        .unwrap();
    assert_eq!(
        slack["connected"], false,
        "another account's connection is invisible"
    );

    // Bob cannot disconnect what Alice connected.
    let (status, _) = authed(&app, &bob, "DELETE", "/api/v1/integrations/slack", None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (status, _) = authed(&app, &alice, "DELETE", "/api/v1/integrations/slack", None).await;
    assert_eq!(status, StatusCode::NO_CONTENT, "but the owner can");
}

#[tokio::test]
async fn integration_validation_rejects_bad_input() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "integ-bad").await;

    // An account label that is only whitespace.
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/integrations/gmail/connect",
        Some(json!({ "account": "   " })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // A service that is not in the catalog.
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/integrations/telegraph/connect",
        Some(json!({ "account": "sid" })),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (status, _) = authed(
        &app,
        &token,
        "DELETE",
        "/api/v1/integrations/telegraph",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

// ---------------------------------------------------------- workflows ----

#[tokio::test]
async fn workflows_can_be_saved_run_and_deleted() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "wf-run").await;

    // An agent to attach, so the card can name it.
    let (_, agent) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/agents",
        Some(json!({
            "name": "Research Agent",
            "role": "Research",
            "tools": ["web_browsing"],
        })),
    )
    .await;
    let agent_id = agent["id"].as_str().unwrap().to_string();

    let (status, wf) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/workflows",
        Some(json!({
            "name": "Weekly competitive scan",
            "prompt": "Scan competitor pricing and summarise the changes",
            "agent_id": agent_id,
            "schedule": "Every Monday, 08:00",
            "steps": ["Open the pricing pages", "Compare with last week", "Write the summary"],
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{wf}");
    assert_eq!(wf["name"], "Weekly competitive scan");
    assert_eq!(wf["agent"], "Research Agent");
    assert_eq!(wf["steps"].as_array().unwrap().len(), 3);
    assert!(wf["last_run_at"].is_null(), "it has never run");
    assert!(
        wf["next_run_at"].is_string(),
        "a schedule computes the next run: {wf}"
    );

    // A manual workflow has nothing to compute, but still holds a plan.
    let (status, manual) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/workflows",
        Some(json!({
            "name": "Release notes from commits",
            "prompt": "Turn the merged commits into release notes",
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{manual}");
    assert_eq!(manual["schedule"], "Manual only");
    assert!(manual["next_run_at"].is_null());
    assert_eq!(
        manual["steps"].as_array().unwrap().len(),
        1,
        "a saved plan always has at least one step"
    );

    // Both are listed for their owner.
    let (_, list) = authed(&app, &token, "GET", "/api/v1/workflows", None).await;
    assert_eq!(list.as_array().unwrap().len(), 2);

    // Running queues a real task carrying the saved instruction and agent.
    let (status, task) = authed(
        &app,
        &token,
        "POST",
        &format!("/api/v1/workflows/{}/run", wf["id"].as_str().unwrap()),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{task}");
    assert_eq!(task["status"], "queued");
    assert_eq!(
        task["prompt"],
        "Scan competitor pricing and summarise the changes"
    );
    assert_eq!(task["agent"], "Research Agent");

    // The task lands in the task list, and the workflow remembers the run.
    let (_, tasks) = authed(&app, &token, "GET", "/api/v1/tasks", None).await;
    assert!(tasks
        .as_array()
        .unwrap()
        .iter()
        .any(|t| t["id"] == task["id"]));

    let (_, list) = authed(&app, &token, "GET", "/api/v1/workflows", None).await;
    let ran = list
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["id"] == wf["id"])
        .unwrap();
    assert!(
        ran["last_run_at"].is_string(),
        "running stamps the last run"
    );

    // Deleting removes it for good.
    let (status, _) = authed(
        &app,
        &token,
        "DELETE",
        &format!("/api/v1/workflows/{}", wf["id"].as_str().unwrap()),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NO_CONTENT);

    let (status, _) = authed(
        &app,
        &token,
        "GET",
        &format!("/api/v1/workflows/{}", wf["id"].as_str().unwrap()),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (_, list) = authed(&app, &token, "GET", "/api/v1/workflows", None).await;
    assert_eq!(list.as_array().unwrap().len(), 1);

    // The task it queued belongs to a throwaway account: take it out of the
    // queue so a real worker never claims work that only a test invented.
    let (status, _) = authed(
        &app,
        &token,
        "PATCH",
        &format!("/api/v1/tasks/{}", task["id"].as_str().unwrap()),
        Some(json!({ "status": "completed" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "the queue is left clean");
}

#[tokio::test]
async fn workflows_stay_with_their_owner() {
    let app = test_app().await;
    let (_, owner) = signed_in(&app, "wf-owner").await;
    let (_, stranger) = signed_in(&app, "wf-stranger").await;

    let (status, wf) = authed(
        &app,
        &owner,
        "POST",
        "/api/v1/workflows",
        Some(json!({ "name": "Private plan", "prompt": "Do the private thing" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let (status, _) = authed(
        &app,
        &stranger,
        "GET",
        &format!("/api/v1/workflows/{}", wf["id"].as_str().unwrap()),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (_, list) = authed(&app, &stranger, "GET", "/api/v1/workflows", None).await;
    assert_eq!(list.as_array().unwrap().len(), 0);

    let (status, _) = authed(
        &app,
        &stranger,
        "POST",
        &format!("/api/v1/workflows/{}/run", wf["id"].as_str().unwrap()),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let (status, _) = authed(
        &app,
        &stranger,
        "DELETE",
        &format!("/api/v1/workflows/{}", wf["id"].as_str().unwrap()),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // The owner still has it.
    let (status, _) = authed(
        &app,
        &owner,
        "GET",
        &format!("/api/v1/workflows/{}", wf["id"].as_str().unwrap()),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
}

#[tokio::test]
async fn workflow_validation_rejects_bad_input() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "wf-bad").await;

    // A name that is only whitespace.
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/workflows",
        Some(json!({ "name": "   ", "prompt": "do something" })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // A schedule the backend cannot fire.
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/workflows",
        Some(json!({
            "name": "Moon phase report",
            "prompt": "do something",
            "schedule": "Every full moon",
        })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // More steps than a card can show.
    let steps: Vec<String> = (0..21).map(|i| format!("step {i}")).collect();
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/workflows",
        Some(json!({ "name": "x", "prompt": "do something", "steps": steps })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // Somebody else's agent cannot be attached to it.
    let (_, other) = signed_in(&app, "wf-other").await;
    let (_, agent) = authed(
        &app,
        &other,
        "POST",
        "/api/v1/agents",
        Some(json!({ "name": "Foreign", "role": "Research" })),
    )
    .await;
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/workflows",
        Some(json!({ "name": "x", "prompt": "do something", "agent_id": agent["id"] })),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // An unknown workflow is a 404, not a 500.
    let (status, _) = authed(
        &app,
        &token,
        "GET",
        &format!("/api/v1/workflows/{}", Uuid::new_v4()),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn the_scheduler_queues_a_task_only_once_per_due_run() {
    let (app, state) = app_and_state().await;
    let (_, token) = signed_in(&app, "sched").await;

    let (status, wf) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/workflows",
        Some(json!({
            "name": "Nightly scan",
            "prompt": "Scan the news",
            "schedule": "Every 6 hours",
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    // Make it due right now, as if the scheduled moment had passed.
    let url = std::env::var("DATABASE_URL").unwrap();
    let pool = sqlx::postgres::PgPoolOptions::new()
        .max_connections(1)
        .connect(&url)
        .await
        .unwrap();
    let id: Uuid = wf["id"].as_str().unwrap().parse().unwrap();
    sqlx::query("UPDATE workflows SET next_run_at = now() - interval '1 minute' WHERE id = $1")
        .bind(id)
        .execute(&pool)
        .await
        .unwrap();

    skypilot_backend::scheduler::tick(&state)
        .await
        .expect("tick succeeds");

    // A queued task now carries the workflow's instruction.
    let (_, tasks) = authed(&app, &token, "GET", "/api/v1/tasks", None).await;
    let queued: Vec<&Value> = tasks
        .as_array()
        .unwrap()
        .iter()
        .filter(|t| t["prompt"] == "Scan the news")
        .collect();
    assert_eq!(queued.len(), 1, "exactly one task per due run");
    assert_eq!(queued[0]["status"], "queued");

    // The schedule moved forward instead of firing again on the next tick.
    let (_, list) = authed(&app, &token, "GET", "/api/v1/workflows", None).await;
    let after = list
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["id"] == wf["id"])
        .unwrap();
    assert!(after["last_run_at"].is_string(), "the run was recorded");
    let next: chrono::DateTime<chrono::Utc> = after["next_run_at"]
        .as_str()
        .expect("next run scheduled")
        .parse()
        .unwrap();
    assert!(next > chrono::Utc::now(), "the next run is in the future");

    skypilot_backend::scheduler::tick(&state)
        .await
        .expect("tick succeeds");
    let (_, tasks) = authed(&app, &token, "GET", "/api/v1/tasks", None).await;
    let queued: Vec<&Value> = tasks
        .as_array()
        .unwrap()
        .iter()
        .filter(|t| t["prompt"] == "Scan the news")
        .collect();
    assert_eq!(queued.len(), 1, "a tick that is not due queues nothing");

    // Leave nothing behind for a running dev server to find: this schedule
    // would otherwise fire six hours from now, and this queued task would be
    // claimed by whoever is running a worker.
    sqlx::query("DELETE FROM workflows WHERE id = $1")
        .bind(id)
        .execute(&pool)
        .await
        .expect("drop the test workflow");
    let task_id: Uuid = queued[0]["id"].as_str().unwrap().parse().unwrap();
    sqlx::query("DELETE FROM tasks WHERE id = $1")
        .bind(task_id)
        .execute(&pool)
        .await
        .expect("drop the test task");
}

// ---------------------------------------------------------------- worker ----

const WORKER: &str = "test-worker-token";

fn worker_req(method: &str, path: &str, token: Option<&str>, body: Option<Value>) -> Request<Body> {
    let mut builder = Request::builder()
        .method(method)
        .uri(path)
        .header("content-type", "application/json");
    if let Some(value) = token {
        builder = builder.header("x-worker-token", value);
    }
    match body {
        Some(b) => builder.body(Body::from(b.to_string())).unwrap(),
        None => builder.body(Body::empty()).unwrap(),
    }
}

#[tokio::test]
async fn worker_endpoints_demand_the_shared_secret() {
    let app = test_app().await;

    // No secret at all.
    let status = send_status(
        &app,
        worker_req("POST", "/api/v1/worker/tasks/claim", None, None),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // A wrong secret is as useless as none.
    let status = send_status(
        &app,
        worker_req("POST", "/api/v1/worker/tasks/claim", Some("nope"), None),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // A user's access token is not a worker credential either.
    let (_, token) = signed_in(&app, "worker-auth").await;
    let status = send_status(
        &app,
        worker_req(
            "POST",
            "/api/v1/worker/tasks/claim",
            Some(token.as_str()),
            None,
        ),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    // The right secret gets through: an unknown task is 404, never 401.
    // (A step is used rather than a claim so this test never takes work
    // away from the test that owns the queue.)
    let probe = Uuid::new_v4();
    let (status, _) = send(
        &app,
        worker_req(
            "POST",
            &format!("/api/v1/worker/tasks/{probe}/steps"),
            Some(WORKER),
            Some(json!({ "message": "ping" })),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn worker_claims_narrates_and_finishes_a_task() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "worker-run").await;

    // An agent with tools, so the worker learns what it is allowed to do.
    let (_, agent) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/agents",
        Some(json!({
            "name": "Browser Scout",
            "role": "Researcher",
            "instructions": "Cite every source you open.",
            "tools": ["web_browsing", "document_writer"],
        })),
    )
    .await;
    let agent_id = agent["id"].as_str().unwrap().to_string();

    let (_, task) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/tasks",
        Some(json!({ "prompt": "Research Axum middleware", "agent_id": agent_id })),
    )
    .await;
    let task_id = task["id"].as_str().unwrap().to_string();
    assert_eq!(task["status"], "queued");

    // The queue is shared with the other tests running against this database,
    // so claim until our own task comes up.
    let mut claim = Value::Null;
    for _ in 0..100 {
        let (status, body) = send(
            &app,
            worker_req("POST", "/api/v1/worker/tasks/claim", Some(WORKER), None),
        )
        .await;
        if status != StatusCode::CREATED {
            break;
        }
        if body["task"]["id"] == task_id.as_str() {
            claim = body;
            break;
        }
    }
    assert_eq!(
        claim["task"]["id"],
        task_id.as_str(),
        "our task is claimable"
    );
    assert_eq!(claim["task"]["status"], "running");
    assert_eq!(claim["agent"]["name"], "Browser Scout");
    assert_eq!(
        claim["agent"]["instructions"],
        "Cite every source you open."
    );
    assert!(
        claim["agent"]["tools"]
            .as_array()
            .unwrap()
            .contains(&json!("web_browsing")),
        "tool allow-list travels with the claim: {}",
        claim["agent"]["tools"]
    );

    // A claimed task can never be handed out twice.
    let (status, body) = send(
        &app,
        worker_req("POST", "/api/v1/worker/tasks/claim", Some(WORKER), None),
    )
    .await;
    assert!(
        status == StatusCode::NOT_FOUND || body["task"]["id"] != task_id.as_str(),
        "task must not be claimed twice"
    );

    // Narrate progress; steps are numbered in order.
    let steps_path = format!("/api/v1/worker/tasks/{task_id}/steps");
    let (status, step) = send(
        &app,
        worker_req(
            "POST",
            &steps_path,
            Some(WORKER),
            Some(json!({ "kind": "browser", "message": "Opened https://example.com" })),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{step}");
    assert_eq!(step["seq"], 1);
    assert_eq!(step["kind"], "browser");

    let (_, step) = send(
        &app,
        worker_req(
            "POST",
            &steps_path,
            Some(WORKER),
            Some(json!({ "message": "Collected 12 results" })),
        ),
    )
    .await;
    assert_eq!(step["seq"], 2);
    assert_eq!(step["kind"], "log", "kind defaults to log");

    // Unknown step kinds are refused.
    let (status, _) = send(
        &app,
        worker_req(
            "POST",
            &steps_path,
            Some(WORKER),
            Some(json!({ "kind": "shout", "message": "loud" })),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // The owner sees the narration, oldest first.
    let (_, rows) = authed(
        &app,
        &token,
        "GET",
        &format!("/api/v1/tasks/{task_id}/steps"),
        None,
    )
    .await;
    let rows = rows.as_array().unwrap();
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0]["message"], "Opened https://example.com");
    assert_eq!(rows[1]["message"], "Collected 12 results");

    // Finish with a result; the dashboard counters follow.
    let (status, done) = send(
        &app,
        worker_req(
            "POST",
            &format!("/api/v1/worker/tasks/{task_id}/finish"),
            Some(WORKER),
            Some(json!({ "status": "completed", "result": "3 sources collected" })),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{done}");
    assert_eq!(done["status"], "completed");
    assert_eq!(done["result"], "3 sources collected");

    let (_, summary) = authed(&app, &token, "GET", "/api/v1/summary", None).await;
    assert_eq!(summary["completed_tasks"], 1);

    // Only terminal statuses are allowed.
    let (status, _) = send(
        &app,
        worker_req(
            "POST",
            &format!("/api/v1/worker/tasks/{task_id}/finish"),
            Some(WORKER),
            Some(json!({ "status": "running" })),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn worker_progress_is_scoped_and_status_is_reported() {
    let app = test_app().await;
    let (_, owner) = signed_in(&app, "steps-owner").await;
    let (_, stranger) = signed_in(&app, "steps-stranger").await;

    let (_, task) = authed(
        &app,
        &owner,
        "POST",
        "/api/v1/tasks",
        Some(json!({ "prompt": "Scan the news" })),
    )
    .await;
    let id = task["id"].as_str().unwrap().to_string();

    // Nothing has checked in yet, so the sidebar would say offline.
    let (_, status) = authed(&app, &owner, "GET", "/api/v1/worker/status", None).await;
    assert_eq!(status["online"], false);

    // A step from the worker doubles as a heartbeat.
    let (status_code, _) = send(
        &app,
        worker_req(
            "POST",
            &format!("/api/v1/worker/tasks/{id}/steps"),
            Some(WORKER),
            Some(json!({ "message": "browsing" })),
        ),
    )
    .await;
    assert_eq!(status_code, StatusCode::CREATED);

    let (_, status) = authed(&app, &owner, "GET", "/api/v1/worker/status", None).await;
    assert_eq!(status["online"], true);

    // Another account sees neither the task nor its narration.
    let (status_code, _) = authed(
        &app,
        &stranger,
        "GET",
        &format!("/api/v1/tasks/{id}/steps"),
        None,
    )
    .await;
    assert_eq!(status_code, StatusCode::NOT_FOUND);

    let (status_code, _) =
        authed(&app, &stranger, "GET", &format!("/api/v1/tasks/{id}"), None).await;
    assert_eq!(status_code, StatusCode::NOT_FOUND);
}

// -------------------------------------------------------------- unknown -----

#[tokio::test]
async fn unknown_routes_return_404() {
    let app = test_app().await;
    let (status, _) = get(&app, "/api/v1/nope", None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

// --------------------------------------------------------------- folders ----

#[tokio::test]
async fn folders_are_approved_listed_and_revoked_per_user() {
    let app = test_app().await;
    let (_, token) = signed_in(&app, "folders").await;

    // Approve one path with write access.
    let (status, folder) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/folders",
        Some(json!({
            "path": "C:\\Users\\sid\\Documents\\SkyPilot",
            "access": "write"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED, "{folder}");
    assert_eq!(folder["access"], "write");
    let id = folder["id"].as_str().unwrap().to_string();

    // A second path defaults to read-only.
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/folders",
        Some(json!({ "path": "C:\\Users\\sid\\Downloads" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);

    let (_, list) = authed(&app, &token, "GET", "/api/v1/folders", None).await;
    let rows = list.as_array().unwrap();
    assert_eq!(rows.len(), 2, "{list}");
    assert_eq!(rows[0]["path"], "C:\\Users\\sid\\Documents\\SkyPilot");
    assert_eq!(rows[1]["access"], "read");
    assert!(rows[0]["created_at"].is_string());

    // The same path twice, a blank path, and an unknown access level fail.
    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/folders",
        Some(json!({ "path": "C:\\Users\\sid\\Documents\\SkyPilot" })),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);

    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/folders",
        Some(json!({ "path": "   " })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let (status, _) = authed(
        &app,
        &token,
        "POST",
        "/api/v1/folders",
        Some(json!({ "path": "C:\\Temp", "access": "root" })),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    // Another account sees none of it, and cannot revoke what it cannot see.
    let (_, other) = signed_in(&app, "folders-other").await;
    let (_, other_list) = authed(&app, &other, "GET", "/api/v1/folders", None).await;
    assert_eq!(other_list.as_array().unwrap().len(), 0);

    let (status, _) = authed(
        &app,
        &other,
        "DELETE",
        &format!("/api/v1/folders/{id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // Revoking drops it from the owner's list and lands in the audit trail.
    let (status, _) = authed(
        &app,
        &token,
        "DELETE",
        &format!("/api/v1/folders/{id}"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NO_CONTENT);

    let (_, list) = authed(&app, &token, "GET", "/api/v1/folders", None).await;
    assert_eq!(list.as_array().unwrap().len(), 1);

    let (_, trail) = authed(&app, &token, "GET", "/api/v1/activity?limit=20", None).await;
    let actions: Vec<&str> = trail
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["action"].as_str().unwrap())
        .collect();
    assert!(actions.contains(&"Approved folder"), "{trail}");
    assert!(actions.contains(&"Removed folder access"), "{trail}");
}
