//! Cloud-sync readiness status endpoints (`/api/v1/sync/*`).

use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::get;
use axum::{Json, Router};
use serde_json::{Value, json};
use stuby_storage::AccountStore;

use crate::error::ApiError;
use crate::routes::auth_extract::AuthUser;
use crate::state::ApiState;

pub fn router() -> Router<ApiState> {
    Router::new().route("/status", get(status))
}

async fn status(State(state): State<ApiState>, user: AuthUser) -> Result<Json<Value>, ApiError> {
    let store = AccountStore::from_db(&state.app.db);
    let sync = store.sync_status(user.user_id).await.map_err(|e| {
        tracing::error!(error = %e, "sync status lookup failed");
        ApiError::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "internal_error",
            "Gagal memeriksa status sinkronisasi",
        )
    })?;
    Ok(Json(json!(sync)))
}
