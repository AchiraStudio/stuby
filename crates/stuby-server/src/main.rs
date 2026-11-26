//! Stuby server binary: loads `.env`, validates the configuration, then serves until Ctrl+C /
//! SIGTERM. All the wiring lives in the library so the desktop app can embed the same server.
//!
//! Pass `--local` (or set `STUBY_LOCAL=1`) to run against a local SQLite database in `.devdb/local`
//! without needing PostgreSQL or a `.env` file.

use anyhow::Context;
use stuby_server::{Config, Server, init_tracing, shutdown_signal};

fn env_is_set(name: &str) -> bool {
    std::env::var(name).is_ok_and(|v| !v.trim().is_empty())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    // Load .env automatically if present (no batch file or manual env exports needed).
    let _ = dotenvy::dotenv();
    init_tracing();

    let local_mode = std::env::args().any(|arg| arg == "--local")
        || std::env::var("STUBY_LOCAL").is_ok_and(|v| v.trim() == "1");

    let config = if local_mode {
        Config::from_local_env()
    } else {
        Config::from_env()
    }
    .context("konfigurasi server tidak valid")?;

    if local_mode {
        let db = config
            .local_db
            .as_deref()
            .map(|p| p.display().to_string())
            .unwrap_or_default();
        if !env_is_set("APP_PASSWORD") && !env_is_set("APP_PASSWORD_HASH") {
            tracing::info!(
                db = %db,
                default_password = Config::DEFAULT_LOCAL_PASSWORD,
                "starting in local SQLite dev mode"
            );
        } else {
            tracing::info!(db = %db, "starting in local SQLite dev mode (custom password)");
        }
    } else {
        tracing::info!(?config, "starting");
    }

    let server = Server::prepare(&config).await?;
    server.run(shutdown_signal()).await?;

    tracing::info!("stuby-server stopped");
    Ok(())
}
