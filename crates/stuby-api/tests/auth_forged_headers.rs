//! Regression tests for audit S-01 / S-09 (plan P0-1): forged identity headers must never
//! authenticate, and a real session must. Runs on the in-memory SQLite backend, so it needs no
//! Postgres: `cargo test -p stuby-api --test auth_forged_headers`.

use std::path::PathBuf;
use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;
use uuid::Uuid;

use stuby_api::auth::{Auth, LoginLimiter, hash_token, new_token};
use stuby_api::{ApiState, router};
use stuby_application::{App, AppConfig};
use stuby_storage::{Db, SessionStore, args};

struct Harness {
    app: Router,
    db: Db,
    sessions: SessionStore,
}

async fn harness() -> Harness {
    let db = Db::open_local_memory().await.expect("in-memory db");
    let sessions = SessionStore::local(&db).expect("local sessions");
    let state = ApiState {
        app: App::new(db.clone(), AppConfig::default()),
        sessions: sessions.clone(),
        auth: Arc::new(Auth::from_password("test-pass-123", false, 7, false).expect("auth")),
        limiter: Arc::new(LoginLimiter::default()),
        local_login: None,
        assets: None,
        static_dir: PathBuf::from("."),
        max_upload_bytes: 1024 * 1024,
    };
    Harness {
        app: router(state),
        db,
        sessions,
    }
}

impl Harness {
    /// A live session for `user_id`; returns the cookie header value.
    async fn session_for(&self, user_id: Uuid) -> String {
        let token = new_token();
        self.sessions
            .create(
                user_id,
                &hash_token(&token),
                stuby_application::util::now(),
                3600.0,
                None,
            )
            .await
            .expect("create session");
        format!("sid={token}")
    }

    async fn app_user_count(&self) -> i64 {
        self.db
            .scalar_i64("SELECT COUNT(*) FROM app_users", args![], -1)
            .await
            .expect("count app_users")
    }

    async fn send(&self, req: Request<Body>) -> (StatusCode, Value) {
        let response = self.app.clone().oneshot(req).await.expect("response");
        let status = response.status();
        let bytes = response
            .into_body()
            .collect()
            .await
            .expect("body")
            .to_bytes();
        let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        (status, body)
    }
}

fn get(uri: &str) -> axum::http::request::Builder {
    Request::get(uri)
}

fn post_json(uri: &str, body: &Value) -> (axum::http::request::Builder, Body) {
    (
        Request::post(uri).header(header::CONTENT_TYPE, "application/json"),
        Body::from(serde_json::to_vec(body).expect("json")),
    )
}

const PROTECTED: &[&str] = &["/api/v1/profiles/me", "/api/v1/tracked-opportunities"];

#[tokio::test]
async fn bearer_token_alone_is_rejected_on_protected_routes() {
    let h = harness().await;
    for uri in PROTECTED {
        let req = get(uri)
            .header(header::AUTHORIZATION, "Bearer anything-at-all")
            .body(Body::empty())
            .unwrap();
        let (status, body) = h.send(req).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{uri}");
        assert_eq!(body["error"]["code"], "unauthorized", "{uri}");
    }
}

#[tokio::test]
async fn x_user_id_and_x_user_role_are_rejected_on_protected_routes() {
    let h = harness().await;
    for uri in PROTECTED {
        for headers in [
            vec![("x-user-id", "someone")],
            vec![("x-user-role", "admin")],
            vec![("x-user-id", "someone"), ("x-user-role", "admin")],
        ] {
            let mut b = get(uri);
            for (k, v) in &headers {
                b = b.header(*k, *v);
            }
            let (status, _) = h.send(b.body(Body::empty()).unwrap()).await;
            assert_eq!(status, StatusCode::UNAUTHORIZED, "{uri} with {headers:?}");
        }
    }
}

#[tokio::test]
async fn forged_admin_headers_cannot_create_opportunities() {
    let h = harness().await;
    let (b, body) = post_json(
        "/api/v1/opportunities",
        &json!({"title": "Pwned", "category": "competition", "deadline": 1800000000.0}),
    );
    let req = b
        .header(header::AUTHORIZATION, "Bearer admin-user")
        .header("x-user-role", "admin")
        .header("x-user-id", "admin-user")
        .body(body)
        .unwrap();
    let (status, body) = h.send(req).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"]["code"], "forbidden");
}

#[tokio::test]
async fn forged_headers_create_no_app_users_rows() {
    let h = harness().await;
    let before = h.app_user_count().await;
    for i in 0..5 {
        let req = get("/api/v1/opportunities")
            .header(header::AUTHORIZATION, format!("Bearer attacker-{i}"))
            .header("x-user-id", format!("attacker-{i}"))
            .body(Body::empty())
            .unwrap();
        let _ = h.send(req).await;
        let req = get("/api/v1/profiles/me")
            .header(header::AUTHORIZATION, format!("Bearer attacker-{i}"))
            .body(Body::empty())
            .unwrap();
        let _ = h.send(req).await;
    }
    assert_eq!(
        h.app_user_count().await,
        before,
        "no row may be created from headers"
    );
}

#[tokio::test]
async fn public_opportunity_list_stays_public_and_ignores_forged_admin() {
    let h = harness().await;
    let plain = h
        .send(get("/api/v1/opportunities").body(Body::empty()).unwrap())
        .await;
    let forged = h
        .send(
            get("/api/v1/opportunities")
                .header("x-user-role", "admin")
                .header(header::AUTHORIZATION, "Bearer admin-user")
                .body(Body::empty())
                .unwrap(),
        )
        .await;
    // The in-memory SQLite backend does not implement the opportunities queries, so the status
    // here is not the point (against Postgres this route answers 200). What matters is that forged
    // admin headers get exactly the response an anonymous caller gets.
    assert_ne!(
        plain.0,
        StatusCode::UNAUTHORIZED,
        "public route must not demand a login"
    );
    assert_ne!(plain.0, StatusCode::FORBIDDEN);
    assert_eq!(plain.0, forged.0);
    assert_eq!(
        plain.1, forged.1,
        "forged headers must not change what an anonymous caller sees"
    );
}

#[tokio::test]
async fn garbage_or_unknown_session_cookie_is_rejected() {
    let h = harness().await;
    for cookie in [
        "sid=garbage",
        "sid=",
        "other=1",
        &format!("sid={}", new_token()),
    ] {
        let req = get("/api/v1/profiles/me")
            .header(header::COOKIE, cookie)
            .body(Body::empty())
            .unwrap();
        let (status, _) = h.send(req).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "cookie {cookie:?}");
    }
}

#[tokio::test]
async fn owner_session_is_admin_and_is_not_overridden_by_headers() {
    let h = harness().await;
    let cookie = h.session_for(h.db.user_id()).await;

    // Admin guard passes (invalid input then fails validation with 400, not 401/403).
    let (b, body) = post_json(
        "/api/v1/opportunities",
        &json!({"title": "", "category": "invalid_category", "deadline": -10.0}),
    );
    let (status, resp) = h
        .send(b.header(header::COOKIE, &cookie).body(body).unwrap())
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{resp}");

    // A header claiming a lower role does not demote it, a header claiming admin is irrelevant.
    let (b, body) = post_json(
        "/api/v1/opportunities",
        &json!({"title": "", "category": "invalid_category", "deadline": -10.0}),
    );
    let (status, _) = h
        .send(
            b.header(header::COOKIE, &cookie)
                .header("x-user-role", "student")
                .body(body)
                .unwrap(),
        )
        .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn non_owner_session_is_a_student_even_with_admin_headers() {
    let h = harness().await;
    let student = Uuid::new_v4();
    h.db.run(
        "INSERT INTO app_users (id, label, role, is_admin) VALUES ($1::uuid, 'alice', 'student', 0)",
        args![student.to_string()],
    )
    .await
    .expect("insert student");
    let cookie = h.session_for(student).await;

    let (b, body) = post_json(
        "/api/v1/opportunities",
        &json!({"title": "Nope", "category": "competition", "deadline": 1800000000.0}),
    );
    let (status, resp) = h
        .send(
            b.header(header::COOKIE, &cookie)
                .header("x-user-role", "admin")
                .header(header::AUTHORIZATION, "Bearer admin-user")
                .body(body)
                .unwrap(),
        )
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN, "{resp}");
}
