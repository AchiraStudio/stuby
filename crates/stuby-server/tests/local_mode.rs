//! The offline app end to end: a real server on a loopback port, a real SQLite file, no settings.

use std::path::PathBuf;

use serde_json::{Value, json};
use stuby_server::{Config, Server};

struct Running {
    base: String,
    http: reqwest::Client,
    dir: PathBuf,
    _stop: tokio::sync::oneshot::Sender<()>,
}

async fn start(token: &str) -> Running {
    stuby_server::init_tracing();
    let dir = std::env::temp_dir().join(format!("stuby-local-{}", uuid::Uuid::new_v4()));
    let config = Config::local(&dir, PathBuf::from("../../app/dist"), 0, token.to_owned());
    let server = Server::prepare(&config)
        .await
        .expect("offline server starts with no settings");
    let addr = server.local_addr().expect("addr");
    let (stop, stopped) = tokio::sync::oneshot::channel::<()>();
    tokio::spawn(async move {
        let _ = server
            .run(async move {
                let _ = stopped.await;
            })
            .await;
    });
    Running {
        base: format!("http://{addr}"),
        http: reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .expect("client"),
        dir,
        _stop: stop,
    }
}

async fn rpc(r: &Running, cookie: &str, action: &str, body: Value) -> (u16, Value) {
    let res = r
        .http
        .post(format!("{}/api/rpc/{action}", r.base))
        .header("cookie", cookie)
        .json(&body)
        .send()
        .await
        .expect("request");
    let status = res.status().as_u16();
    (status, res.json().await.unwrap_or(Value::Null))
}

#[tokio::test]
async fn offline_app_signs_in_once_and_serves_the_study_features() {
    let r = start("secret-token-123").await;

    // Closed to everyone but the app's own window.
    let no_cookie = r
        .http
        .post(format!("{}/api/rpc/ping", r.base))
        .send()
        .await
        .unwrap();
    assert_eq!(no_cookie.status(), 401);
    let wrong = r
        .http
        .get(format!("{}/api/local-login?t=nope", r.base))
        .send()
        .await
        .unwrap();
    assert_eq!(wrong.status(), 403);

    let ok = r
        .http
        .get(format!("{}/api/local-login?t=secret-token-123", r.base))
        .send()
        .await
        .unwrap();
    assert_eq!(ok.status(), 302);
    let cookie = ok
        .headers()
        .get("set-cookie")
        .expect("cookie")
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_owned();
    let again = r
        .http
        .get(format!("{}/api/local-login?t=secret-token-123", r.base))
        .send()
        .await
        .unwrap();
    assert_eq!(again.status(), 403, "the token is single use");

    let session: Value = r
        .http
        .get(format!("{}/api/session", r.base))
        .header("cookie", &cookie)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(session["authenticated"], true);

    for action in [
        "ping",
        "get_settings",
        "list_subjects",
        "list_documents",
        "list_quizzes",
        "cards_stats",
        "cards_due",
        "cards_export",
        "dashboard",
        "progress",
        "play_hub",
        "concepts_list",
    ] {
        let (status, body) = rpc(&r, &cookie, action, json!({})).await;
        assert_eq!(status, 200, "{action}: {body}");
        assert_eq!(body["ok"], true, "{action}: {body}");
    }

    // Writes, reads back, JSON-ish settings, upsert.
    let (status, created) = rpc(&r, &cookie, "create_subject", json!({"name": "Matematika"})).await;
    assert_eq!(status, 200, "{created}");
    let (_, subjects) = rpc(&r, &cookie, "list_subjects", json!({})).await;
    assert_eq!(
        subjects["data"]["subjects"][0]["name"], "Matematika",
        "{subjects}"
    );
    assert_eq!(subjects["data"]["subjects"][0]["doc_count"], 0);

    let (status, saved) = rpc(
        &r,
        &cookie,
        "save_settings",
        json!({"settings": {"daily_goal_min": "25"}}),
    )
    .await;
    assert_eq!(status, 200, "{saved}");
    let (_, settings) = rpc(&r, &cookie, "get_settings", json!({})).await;
    assert_eq!(
        settings["data"]["settings"]["daily_goal_min"], "25",
        "{settings}"
    );

    let (status, logged) = rpc(&r, &cookie, "log_study", json!({"seconds": 90})).await;
    assert_eq!(status, 200, "{logged}");
    let (_, dash) = rpc(&r, &cookie, "dashboard", json!({})).await;
    assert_eq!(dash["ok"], true, "{dash}");

    // It really is a file on disk, so the data survives a restart.
    assert!(r.dir.join("stuby.db").is_file());
    let _ = std::fs::remove_dir_all(&r.dir);
}

#[tokio::test]
async fn multi_account_local_signup_signin_isolation_and_sync_status() {
    let r = start("unused-local-token").await;

    // Fresh local device: anonymous, no accounts registered yet.
    let initial: Value = r
        .http
        .get(format!("{}/api/session", r.base))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(initial["authenticated"], false);
    assert_eq!(initial["has_accounts"], false);
    assert_eq!(initial["local_mode"], true);

    // 1. Alice signs up
    let alice_signup = r
        .http
        .post(format!("{}/api/signup", r.base))
        .json(&json!({
            "display_name": "Alice",
            "email": "Alice@Example.com",
            "password": "alice-password-123"
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(alice_signup.status(), 201);
    let alice_cookie = alice_signup
        .headers()
        .get("set-cookie")
        .expect("alice cookie")
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_owned();
    let alice_body: Value = alice_signup.json().await.unwrap();
    assert_eq!(alice_body["ok"], true);
    assert_eq!(alice_body["user"]["email"], "alice@example.com");
    assert_eq!(alice_body["user"]["display_name"], "Alice");
    assert_eq!(alice_body["user"]["sync_status"], "local_only");

    // Duplicate email (case-insensitive) is rejected with 409
    let dup = r
        .http
        .post(format!("{}/api/signup", r.base))
        .json(&json!({
            "display_name": "Alice Copy",
            "email": "ALICE@example.com",
            "password": "another-password-123"
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(dup.status(), 409);

    // Alice creates a subject in her isolated workspace
    let (status, created) = rpc(
        &r,
        &alice_cookie,
        "create_subject",
        json!({"name": "Algoritma"}),
    )
    .await;
    assert_eq!(status, 200, "{created}");

    // Sync status reports local SQLite mode, Supabase readiness, and queued mutations
    let sync: Value = r
        .http
        .get(format!("{}/api/v1/sync/status", r.base))
        .header("cookie", &alice_cookie)
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(sync["mode"], "local_sqlite");
    assert_eq!(sync["provider"], "supabase");
    assert_eq!(sync["ready_for_cloud"], true);
    assert!(
        sync["pending_changes"].as_i64().unwrap_or(0) >= 2,
        "expected signup + create_subject in sync_outbox: {sync}"
    );

    // 2. Bob signs up on the same local database
    let bob_signup = r
        .http
        .post(format!("{}/api/signup", r.base))
        .json(&json!({
            "display_name": "Bob",
            "email": "bob@example.com",
            "password": "bob-password-123"
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(bob_signup.status(), 201);
    let bob_cookie = bob_signup
        .headers()
        .get("set-cookie")
        .expect("bob cookie")
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_owned();

    // Bob's workspace is strictly isolated from Alice's subjects
    let (status, bob_subjects) = rpc(&r, &bob_cookie, "list_subjects", json!({})).await;
    assert_eq!(status, 200, "{bob_subjects}");
    assert_eq!(
        bob_subjects["data"]["subjects"]
            .as_array()
            .map(Vec::len)
            .unwrap_or(99),
        0,
        "Bob must not see Alice's data: {bob_subjects}"
    );

    // 3. Wrong password is rejected; valid email + password signs Alice back in
    let bad_login = r
        .http
        .post(format!("{}/api/login", r.base))
        .json(&json!({
            "email": "alice@example.com",
            "password": "wrong-password"
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(bad_login.status(), 401);

    let good_login = r
        .http
        .post(format!("{}/api/login", r.base))
        .json(&json!({
            "email": "ALICE@example.com",
            "password": "alice-password-123"
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(good_login.status(), 200);
    let alice_cookie_2 = good_login
        .headers()
        .get("set-cookie")
        .expect("alice cookie 2")
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_owned();
    let (_, alice_subjects) = rpc(&r, &alice_cookie_2, "list_subjects", json!({})).await;
    assert_eq!(
        alice_subjects["data"]["subjects"][0]["name"], "Algoritma",
        "{alice_subjects}"
    );

    // 4. Local SQLite supports peer_profiles, opportunities, and tracked_opportunities cleanly
    let me_res = r
        .http
        .get(format!("{}/api/v1/profiles/me", r.base))
        .header("cookie", &alice_cookie_2)
        .send()
        .await
        .unwrap();
    assert_eq!(me_res.status(), 200);
    let me_body: Value = me_res.json().await.unwrap();
    assert_eq!(me_body["profile"]["full_name"], "Alice");

    let list_profiles = r
        .http
        .get(format!("{}/api/v1/profiles?search=Alice", r.base))
        .header("cookie", &alice_cookie_2)
        .send()
        .await
        .unwrap();
    assert_eq!(list_profiles.status(), 200);

    let list_opps = r
        .http
        .get(format!("{}/api/v1/opportunities?major=Informatika", r.base))
        .header("cookie", &alice_cookie_2)
        .send()
        .await
        .unwrap();
    assert_eq!(list_opps.status(), 200);

    let list_tracked = r
        .http
        .get(format!("{}/api/v1/tracked-opportunities", r.base))
        .header("cookie", &alice_cookie_2)
        .send()
        .await
        .unwrap();
    assert_eq!(list_tracked.status(), 200);

    let _ = std::fs::remove_dir_all(&r.dir);
}
