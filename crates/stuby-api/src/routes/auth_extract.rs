//! Authentication and role extraction for /api/v1 routes.
//!
//! Identity comes from exactly one place: the server-side session behind the `sid` cookie that
//! `/api/login` issues. Request headers never establish identity or role (audit S-01, S-09): no
//! `Authorization: Bearer`, no `X-User-Id`, no `X-User-Role`. The role is derived on the server.

use axum::extract::FromRequestParts;
use axum::http::StatusCode;
use axum::http::header;
use axum::http::request::Parts;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::error::ApiError;
use crate::state::ApiState;

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user_id: Uuid,
    pub user_id_str: String,
    pub role: String,
    pub is_admin: bool,
}

/// Maps an arbitrary label to a stable UUID. **Test helper only**: production code must never
/// derive an identity from client-supplied text. It stays public so the older Postgres test suites
/// still compile while they are ported to session cookies.
#[doc(hidden)]
pub fn parse_or_deterministic_uuid(s: &str) -> Uuid {
    if let Ok(uid) = Uuid::parse_str(s) {
        return uid;
    }
    let mut hash = Sha256::digest(s.as_bytes());
    // Set version 4 and RFC 4122 variant bits
    hash[6] = (hash[6] & 0x0f) | 0x40; // Version 4
    hash[8] = (hash[8] & 0x3f) | 0x80; // Variant 10xx
    let mut bytes = [0u8; 16];
    bytes.copy_from_slice(&hash[..16]);
    Uuid::from_bytes(bytes)
}

fn unauthorized() -> ApiError {
    ApiError::new(StatusCode::UNAUTHORIZED, "unauthorized", "Belum login")
}

/// The value of the `sid` cookie, if the request carries one.
fn session_cookie(parts: &Parts) -> Option<String> {
    parts
        .headers
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|cookie_hdr| {
            cookie_hdr.split(';').find_map(|p| {
                let (k, v) = p.trim().split_once('=')?;
                (k == "sid").then(|| v.to_owned())
            })
        })
}

impl FromRequestParts<ApiState> for AuthUser {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &ApiState,
    ) -> Result<Self, Self::Rejection> {
        let token = session_cookie(parts).ok_or_else(unauthorized)?;
        let now = stuby_application::util::now();
        let token_hash = crate::auth::hash_token(&token);

        let uid = match state.sessions.lookup(&token_hash, now).await {
            Ok(Some(uid)) => uid,
            // Unknown, expired or revoked session, or the store is unreachable: never fall back
            // to anything else.
            _ => return Err(unauthorized()),
        };

        let store = stuby_storage::AccountStore::from_db(&state.app.db);
        let account = store.find_by_id(uid).await.ok().flatten();
        let is_admin =
            uid == state.app.db.user_id() || account.as_ref().is_some_and(|acc| acc.is_admin);
        let role = account
            .map(|acc| acc.role)
            .unwrap_or_else(|| if is_admin { "admin" } else { "student" }.to_owned());
        Ok(AuthUser {
            user_id: uid,
            user_id_str: uid.to_string(),
            role,
            is_admin,
        })
    }
}

/// Like [`AuthUser`] for routes that are public but behave differently for a signed-in user.
/// Resolves the session only; a forged header or a bad cookie just means "anonymous".
#[derive(Debug, Clone)]
pub struct OptionalAuthUser(pub Option<AuthUser>);

impl FromRequestParts<ApiState> for OptionalAuthUser {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &ApiState,
    ) -> Result<Self, Self::Rejection> {
        match AuthUser::from_request_parts(parts, state).await {
            Ok(user) => Ok(OptionalAuthUser(Some(user))),
            Err(_) => Ok(OptionalAuthUser(None)),
        }
    }
}
