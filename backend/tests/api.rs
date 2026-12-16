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
    let url = std::env::var("DATABASE_URL").expect("set DATABASE_URL to run integration tests");
    let pool = sqlx::postgres::PgPoolOptions::new()
        .max_connections(2)
        .connect(&url)
        .await
        .expect("connect to test database");
    run_migrations(&pool).await.expect("run migrations");

    let config = Config {
        database_url: url,
        jwt_secret: "integration-test-secret-that-is-32-chars".into(),
        access_ttl_secs: 300,
        refresh_ttl_secs: 86_400,
        bind_addr: "127.0.0.1:0".into(),
        cors_allow_origin: "*".into(),
    };
    build_router(AppState::from_pool(pool, config))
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
        serde_json::from_slice(&bytes).expect("response is valid JSON")
    };
    (status, value)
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

// -------------------------------------------------------------- unknown -----

#[tokio::test]
async fn unknown_routes_return_404() {
    let app = test_app().await;
    let (status, _) = get(&app, "/api/v1/nope", None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}
