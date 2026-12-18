//! SkyPilot backend: authentication, users, agents, tasks and AI
//! orchestration. Phase 1-2 of the project plan ships auth and the
//! database-backed status route; later phases nest more routers here.

pub mod activity;
pub mod auth;
pub mod config;
pub mod error;
pub mod events;
pub mod routes;
pub mod scheduler;
pub mod state;
pub mod worker;
pub mod ws;

use axum::Router;
use tower_http::cors::{AllowOrigin, Any, CorsLayer};
use tower_http::trace::TraceLayer;

pub use config::Config;
pub use state::AppState;

/// Builds the application router. Kept separate from `main` so integration
/// tests can drive it without binding a port.
pub fn build_router(state: AppState) -> Router {
    // `*` keeps local development wide open; anything else is a
    // comma-separated list, because the dashboard (Vite) and the Tauri
    // desktop shell each come from their own origin.
    let cors = match state.config.cors_allow_origin.trim() {
        "*" => CorsLayer::new()
            .allow_origin(Any)
            .allow_methods(Any)
            .allow_headers(Any),
        list => {
            let origins: Vec<axum::http::HeaderValue> = list
                .split(',')
                .map(str::trim)
                .filter(|origin| !origin.is_empty())
                .map(|origin| {
                    origin
                        .parse()
                        .expect("CORS_ALLOW_ORIGIN must be origins separated by commas, or *")
                })
                .collect();
            CorsLayer::new()
                .allow_origin(AllowOrigin::list(origins))
                .allow_methods(tower_http::cors::Any)
                .allow_headers(tower_http::cors::Any)
        }
    };

    Router::new()
        .merge(routes::router())
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(state)
}

/// Runs pending SQLx migrations. Called on startup and by CI.
pub async fn run_migrations(pool: &sqlx::PgPool) -> anyhow::Result<()> {
    sqlx::migrate!("./migrations").run(pool).await?;
    Ok(())
}
