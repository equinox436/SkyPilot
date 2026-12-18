use std::net::SocketAddr;

use tracing_subscriber::EnvFilter;

use skypilot_backend::{build_router, run_migrations, AppState, Config};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();

    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,tower_http=debug,sqlx=warn".into()),
        )
        .init();

    let config = Config::from_env()?;
    let bind_addr = config.bind_addr.clone();

    let state = AppState::new(config).await?;
    run_migrations(&state.db).await?;
    tracing::info!("database migrations applied");

    // Saved workflows fire from here; their next run lives in the database,
    // so a restart picks up anything that came due while the API was down.
    skypilot_backend::scheduler::spawn(state.clone());

    let app = build_router(state);
    let addr: SocketAddr = bind_addr.parse()?;
    let listener = tokio::net::TcpListener::bind(addr).await?;
    tracing::info!("SkyPilot backend listening on http://{addr}");

    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await?;
    Ok(())
}
