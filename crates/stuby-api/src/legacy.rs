//! The API the original frontend speaks, reproduced exactly (`server/server.js`):
//!
//! * `POST /api/login`, `POST /api/logout`, `GET /api/session`, `GET /api/status`
//! * `POST /api/rpc/:action` -> `{ "ok": true, "data": ... }` or `{ "error": "..." }`
//! * static files and the single-page-app fallback, with the same security headers.
//!
//! Error bodies are Indonesian and carry only `error` (+ `offline`), as before.

use std::net::SocketAddr;
use std::time::Duration;

use axum::Json;
use axum::body::Bytes;
use axum::extract::{ConnectInfo, Extension, Path, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use serde_json::{Value, json};
use stuby_application::{AppError, handlers};
use stuby_storage::{AccountError, AccountStore, CreateAccountInput, Uuid};

use crate::auth::{hash_password, hash_token, new_token, verify_password_hash};
use crate::state::ApiState;

const COOKIE: &str = "sid";

/// Request extension populated by [`require_auth`] with the active session's user UUID.
#[derive(Clone, Copy, Debug)]
pub struct AuthenticatedUserId(pub Uuid);

fn error_body(status: StatusCode, message: &str) -> Response {
    (status, Json(json!({ "error": message }))).into_response()
}

fn cookie_value(headers: &HeaderMap) -> Option<String> {
    let raw = headers.get(header::COOKIE)?.to_str().ok()?;
    raw.split(';').find_map(|part| {
        let (name, value) = part.trim().split_once('=')?;
        (name == COOKIE).then(|| value.to_owned())
    })
}

fn client_key(state: &ApiState, headers: &HeaderMap, peer: SocketAddr) -> String {
    if state.auth.trust_proxy
        && let Some(first) = headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.split(',').next())
            .map(str::trim)
            .filter(|s| !s.is_empty())
    {
        return first.to_owned();
    }
    peer.ip().to_string()
}

fn set_cookie(state: &ApiState, value: &str, max_age: u64) -> HeaderValue {
    let mut cookie =
        format!("{COOKIE}={value}; HttpOnly; SameSite=Strict; Path=/; Max-Age={max_age}");
    if state.auth.cookie_secure {
        cookie.push_str("; Secure");
    }
    HeaderValue::from_str(&cookie).unwrap_or_else(|_| HeaderValue::from_static(""))
}

/// Resolve the live session's user UUID, if any.
pub async fn authenticated_user_id(state: &ApiState, headers: &HeaderMap) -> Option<Uuid> {
    let token = cookie_value(headers)?;
    let now = stuby_application::util::now();
    match state.sessions.lookup(&hash_token(&token), now).await {
        Ok(Some(user)) => Some(user),
        Ok(None) => None,
        Err(e) => {
            tracing::error!(error = %e, "session lookup failed");
            None
        }
    }
}

/// Is this request logged in? (A live server-side session belonging to any local or owner account.)
pub async fn is_authenticated(state: &ApiState, headers: &HeaderMap) -> bool {
    authenticated_user_id(state, headers).await.is_some()
}

/// Middleware: 401 `{"error":"Belum login"}` unless the request carries a live session.
pub async fn require_auth(
    State(state): State<ApiState>,
    mut request: axum::extract::Request,
    next: Next,
) -> Response {
    if let Some(uid) = authenticated_user_id(&state, request.headers()).await {
        request.extensions_mut().insert(AuthenticatedUserId(uid));
        next.run(request).await
    } else {
        error_body(StatusCode::UNAUTHORIZED, "Belum login")
    }
}

fn json_string_field(body: &Value, key: &str) -> String {
    body.get(key)
        .map(|v| v.as_str().map_or_else(|| v.to_string(), str::to_owned))
        .unwrap_or_default()
}

/// `POST /api/signup` (and `/api/v1/auth/signup`): create a local account with Argon2id password
/// hashing, initialize cloud-sync metadata, and sign in immediately with a session cookie.
pub async fn signup(
    State(state): State<ApiState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if state.limiter.limited(&client_key(&state, &headers, peer)) {
        return error_body(
            StatusCode::TOO_MANY_REQUESTS,
            "Terlalu banyak percobaan. Coba lagi sebentar.",
        );
    }
    let Ok(parsed) = serde_json::from_slice::<Value>(&body) else {
        return error_body(StatusCode::BAD_REQUEST, "JSON tidak valid");
    };
    let display_name = json_string_field(&parsed, "display_name");
    let email = json_string_field(&parsed, "email");
    let password = json_string_field(&parsed, "password");

    if password.chars().count() < 8 {
        return error_body(StatusCode::BAD_REQUEST, "Kata sandi minimal 8 karakter");
    }
    if password.chars().count() > 128 {
        return error_body(StatusCode::BAD_REQUEST, "Kata sandi terlalu panjang");
    }

    let password_hash = match hash_password(password).await {
        Ok(h) => h,
        Err(e) => {
            tracing::error!(error = %e, "password hashing failed");
            return error_body(StatusCode::INTERNAL_SERVER_ERROR, "Kesalahan server");
        }
    };

    let now = stuby_application::util::now();
    let store = AccountStore::from_db(&state.app.db);
    let account = match store
        .create_account(
            CreateAccountInput {
                email,
                display_name,
                password_hash,
            },
            now,
        )
        .await
    {
        Ok(acc) => acc,
        Err(AccountError::EmailTaken) => {
            return error_body(StatusCode::CONFLICT, "Email sudah terdaftar");
        }
        Err(AccountError::InvalidInput(msg)) => {
            return error_body(StatusCode::BAD_REQUEST, &msg);
        }
        Err(AccountError::Storage(e)) => {
            tracing::error!(error = %e, "account creation failed");
            return error_body(StatusCode::INTERNAL_SERVER_ERROR, "Kesalahan server");
        }
    };

    match start_session_for(&state, account.id, &headers).await {
        Ok(cookie) => {
            let mut response = (
                StatusCode::CREATED,
                Json(json!({ "ok": true, "user": account })),
            )
                .into_response();
            response.headers_mut().insert(header::SET_COOKIE, cookie);
            response
        }
        Err(response) => response,
    }
}

pub async fn login(
    State(state): State<ApiState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if state.limiter.limited(&client_key(&state, &headers, peer)) {
        return error_body(
            StatusCode::TOO_MANY_REQUESTS,
            "Terlalu banyak percobaan. Coba lagi sebentar.",
        );
    }
    let parsed = serde_json::from_slice::<Value>(&body).unwrap_or(Value::Null);
    let email = json_string_field(&parsed, "email");
    let password = json_string_field(&parsed, "password");

    let store = AccountStore::from_db(&state.app.db);

    if !email.trim().is_empty() {
        let found = match store.find_by_email(&email).await {
            Ok(v) => v,
            Err(e) => {
                tracing::error!(error = %e, "account lookup failed");
                return error_body(StatusCode::INTERNAL_SERVER_ERROR, "Kesalahan server");
            }
        };
        let Some(record) = found else {
            // Spend comparable work via state.auth.verify to avoid trivial timing side channels.
            let _ = state.auth.verify(password).await;
            return error_body(StatusCode::UNAUTHORIZED, "Email atau kata sandi salah");
        };
        if !verify_password_hash(password, record.password_hash).await {
            return error_body(StatusCode::UNAUTHORIZED, "Email atau kata sandi salah");
        }
        return match start_session_for(&state, record.account.id, &headers).await {
            Ok(cookie) => {
                let mut response =
                    Json(json!({ "ok": true, "user": record.account })).into_response();
                response.headers_mut().insert(header::SET_COOKIE, cookie);
                response
            }
            Err(response) => response,
        };
    }

    // Legacy single-owner password login (kept for backward compatibility and server admin env).
    if !state.auth.verify(password).await {
        return error_body(StatusCode::UNAUTHORIZED, "Password salah");
    }
    let owner_id = state.app.db.user_id();
    let user = store.find_by_id(owner_id).await.ok().flatten();
    match start_session_for(&state, owner_id, &headers).await {
        Ok(cookie) => {
            let mut response = Json(json!({ "ok": true, "user": user })).into_response();
            response.headers_mut().insert(header::SET_COOKIE, cookie);
            response
        }
        Err(response) => response,
    }
}

/// Creates a server-side session for `user_id` and returns the `Set-Cookie` value.
async fn start_session_for(
    state: &ApiState,
    user_id: Uuid,
    headers: &HeaderMap,
) -> Result<HeaderValue, Response> {
    let token = new_token();
    let user_agent = headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok());
    let now = stuby_application::util::now();
    if let Err(e) = state
        .sessions
        .create(
            user_id,
            &hash_token(&token),
            now,
            state.auth.session_seconds,
            user_agent,
        )
        .await
    {
        tracing::error!(error = %e, "could not create session");
        return Err(error_body(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Kesalahan server",
        ));
    }
    Ok(set_cookie(state, &token, state.auth.session_seconds as u64))
}

/// `GET /api/local-login?t=<token>`: the offline app's own window signs itself in (once per
/// launch) and lands on the home page. Any other caller gets 403.
pub async fn local_login(
    State(state): State<ApiState>,
    headers: HeaderMap,
    axum::extract::Query(query): axum::extract::Query<std::collections::HashMap<String, String>>,
) -> Response {
    let allowed = match (&state.local_login, query.get("t")) {
        (Some(gate), Some(token)) => gate.consume(token),
        _ => false,
    };
    if !allowed {
        return error_body(StatusCode::FORBIDDEN, "Tidak diizinkan");
    }
    match start_session_for(&state, state.app.db.user_id(), &headers).await {
        Ok(cookie) => {
            let mut response = (StatusCode::FOUND, [(header::LOCATION, "/")]).into_response();
            response.headers_mut().insert(header::SET_COOKIE, cookie);
            response
        }
        Err(response) => response,
    }
}

pub async fn logout(State(state): State<ApiState>, headers: HeaderMap) -> Response {
    if let Some(token) = cookie_value(&headers) {
        // Unlike the legacy stateless cookie, this really ends the session on the server.
        if let Err(e) = state.sessions.revoke(&hash_token(&token)).await {
            tracing::error!(error = %e, "could not revoke session");
        }
    }
    let mut response = Json(json!({ "ok": true })).into_response();
    response
        .headers_mut()
        .insert(header::SET_COOKIE, set_cookie(&state, "", 0));
    response
}

pub async fn session(State(state): State<ApiState>, headers: HeaderMap) -> Json<Value> {
    let store = AccountStore::from_db(&state.app.db);
    let has_accounts = store.has_registered_accounts().await.unwrap_or(false);
    let local_mode = state.app.db.is_local();
    if let Some(uid) = authenticated_user_id(&state, &headers).await {
        let user = store.find_by_id(uid).await.ok().flatten();
        Json(json!({
            "authenticated": true,
            "has_accounts": has_accounts,
            "local_mode": local_mode,
            "user": user
        }))
    } else {
        Json(json!({
            "authenticated": false,
            "has_accounts": has_accounts,
            "local_mode": local_mode,
            "user": Value::Null
        }))
    }
}

/// The legacy UI polled "is the home PC online". The server now owns the data, so it is always "on".
pub async fn status() -> Json<Value> {
    Json(json!({ "agent": true }))
}

/// Per-action time limits, as in the legacy server.
fn timeout_for(action: &str) -> Duration {
    Duration::from_secs(match action {
        "chat_send" | "notes_ask" => 120,
        "play_turn" => 180,
        "llm_check" => 60,
        _ => 25,
    })
}

/// Map an application error to the legacy HTTP error shape.
pub fn app_error_response(error: &AppError) -> Response {
    match error {
        AppError::User(message) => error_body(StatusCode::BAD_REQUEST, message),
        AppError::UnknownAction(_) => error_body(StatusCode::NOT_FOUND, "Action tidak dikenal"),
        other => {
            tracing::error!(error = %other, "request failed");
            error_body(StatusCode::INTERNAL_SERVER_ERROR, "Kesalahan server")
        }
    }
}

fn is_mutating_rpc(action: &str) -> bool {
    const PREFIXES: &[&str] = &[
        "create_",
        "update_",
        "delete_",
        "save_",
        "log_",
        "review_",
        "submit_",
        "reset_",
        "rename_",
        "move_",
        "toggle_",
        "archive_",
        "cards_add",
        "cards_edit",
        "cards_delete",
        "cards_review",
        "notes_save",
        "play_start",
        "play_turn",
        "play_finish",
        "chat_send",
    ];
    PREFIXES.iter().any(|p| action.starts_with(p))
}

pub async fn rpc(
    State(state): State<ApiState>,
    Extension(AuthenticatedUserId(uid)): Extension<AuthenticatedUserId>,
    Path(action): Path<String>,
    body: Bytes,
) -> Response {
    if !handlers::is_known(&action) {
        return error_body(StatusCode::NOT_FOUND, "Action tidak dikenal");
    }
    let params: Value = if body.is_empty() {
        json!({})
    } else {
        match serde_json::from_slice(&body) {
            Ok(v) => v,
            Err(_) => return error_body(StatusCode::BAD_REQUEST, "JSON tidak valid"),
        }
    };
    let params = if params.is_object() {
        params
    } else {
        json!({})
    };
    let user_app = match state.app.for_user(uid).await {
        Ok(app) => app,
        Err(e) => {
            tracing::error!(error = %e, user_id = %uid, "failed to open user workspace");
            return error_body(StatusCode::INTERNAL_SERVER_ERROR, "Kesalahan server");
        }
    };
    match tokio::time::timeout(
        timeout_for(&action),
        handlers::dispatch(&user_app, &action, &params, None),
    )
    .await
    {
        Ok(Ok(data)) => {
            if is_mutating_rpc(&action) {
                let store = AccountStore::from_db(&state.app.db);
                let now = stuby_application::util::now();
                let _ = store
                    .enqueue_outbox(uid, "rpc", &action, "mutation", Some(&params), now)
                    .await;
            }
            Json(json!({ "ok": true, "data": data })).into_response()
        }
        Ok(Err(error)) => app_error_response(&error),
        Err(_) => error_body(
            StatusCode::GATEWAY_TIMEOUT,
            "Server tidak membalas tepat waktu.",
        ),
    }
}

/// Unknown `/api/*` paths.
pub async fn api_not_found() -> Response {
    error_body(StatusCode::NOT_FOUND, "Endpoint tidak ditemukan")
}

/// Security headers of the legacy server, added to every response.
pub async fn security_headers(request: axum::extract::Request, next: Next) -> Response {
    let cache = cache_policy(request.uri().path());
    let mut response = next.run(request).await;
    let ok = response.status().is_success();
    let headers = response.headers_mut();
    if ok && let Some(policy) = cache {
        headers.insert(header::CACHE_CONTROL, HeaderValue::from_static(policy));
    }
    for (name, value) in [
        (
            "content-security-policy",
            "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; \
             connect-src 'self' ipc: http://ipc.localhost https://ipc.localhost; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        ),
        ("x-content-type-options", "nosniff"),
        ("referrer-policy", "no-referrer"),
        ("x-frame-options", "DENY"),
    ] {
        headers.insert(name, HeaderValue::from_static(value));
    }
    response
}

/// Browser caching of static files. Fonts and vendored libraries never change under the same
/// name, so they are cached for a day; the app's own HTML/JS/CSS must be revalidated on every
/// load (a cheap 304) so an update is picked up immediately instead of after heuristic expiry.
/// API responses carry no policy.
fn cache_policy(path: &str) -> Option<&'static str> {
    if path.starts_with("/api/") {
        None
    } else if path.starts_with("/fonts/") || path.starts_with("/vendor/") {
        Some("public, max-age=86400")
    } else {
        Some("no-cache")
    }
}

/// Does the last path segment look like a file (`/fonts/x.woff2`) rather than an app route?
pub fn looks_like_file(path: &str) -> bool {
    path.rsplit('/')
        .next()
        .is_some_and(|name| name.contains('.'))
}

/// Single-page-app fallback: unknown *routes* get `index.html`, but a missing *file* is a real 404.
/// Serving HTML for a missing font or script is what produced "OTS parsing error: invalid
/// sfntVersion" in the browser console instead of an honest "not found".
pub async fn spa_fallback(State(state): State<ApiState>, uri: axum::http::Uri) -> Response {
    if looks_like_file(uri.path()) {
        return (StatusCode::NOT_FOUND, "Not found").into_response();
    }
    match tokio::fs::read(state.static_dir.join("index.html")).await {
        Ok(bytes) => ([(header::CONTENT_TYPE, "text/html; charset=utf-8")], bytes).into_response(),
        Err(_) => (StatusCode::NOT_FOUND, "Not found").into_response(),
    }
}

/// Serves the UI compiled into the app (see [`crate::state::Assets`]): the file when it exists,
/// `index.html` for app routes, a real 404 for a missing file.
pub async fn embedded_assets(State(state): State<ApiState>, uri: axum::http::Uri) -> Response {
    let Some(assets) = state.assets.as_ref() else {
        return (StatusCode::NOT_FOUND, "Not found").into_response();
    };
    let path = uri.path().trim_start_matches('/');
    let wanted = if path.is_empty() || !looks_like_file(path) {
        "index.html"
    } else {
        path
    };
    match assets(wanted) {
        // A missing file must not be answered with the HTML shell.
        Some((_, mime))
            if wanted != "index.html"
                && !wanted.ends_with(".html")
                && mime.starts_with("text/html") =>
        {
            (StatusCode::NOT_FOUND, "Not found").into_response()
        }
        Some((bytes, mime)) => ([(header::CONTENT_TYPE, mime)], bytes).into_response(),
        None => (StatusCode::NOT_FOUND, "Not found").into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn files_are_told_apart_from_routes() {
        assert!(looks_like_file("/fonts/nunito-latin.woff2"));
        assert!(looks_like_file("/app.js"));
        assert!(!looks_like_file("/"));
        assert!(!looks_like_file("/materi/12"));
    }

    #[test]
    fn cache_policy_by_path() {
        assert_eq!(cache_policy("/api/rpc/dashboard"), None);
        assert_eq!(
            cache_policy("/fonts/a.woff2"),
            Some("public, max-age=86400")
        );
        assert_eq!(cache_policy("/app.js"), Some("no-cache"));
    }
}
