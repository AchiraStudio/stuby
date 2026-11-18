//! Shared helpers for the Postgres route suites: real server-side sessions instead of forged
//! headers (audit S-01 / plan P0-3).
//!
//! The suites address users by a short label such as `student-alice` or `admin-user`. `seed_sessions`
//! creates one live session per label, and `cookie_for` turns the label into the `Cookie` header
//! value. The role is never sent: the server derives it (the owner is the admin, everyone else is a
//! student), which is exactly what the suites are meant to exercise.
#![allow(dead_code)]

use sqlx::postgres::PgConnectOptions;
use stuby_api::auth::hash_token;
use stuby_api::routes::auth_extract::parse_or_deterministic_uuid;
use stuby_storage::{Db, SessionStore, args};
use uuid::Uuid;

/// The label the suites use for the owner (the only admin).
pub const ADMIN_LABEL: &str = "admin-user";

/// Labels that become ordinary student accounts.
pub const STUDENT_LABELS: &[&str] = &[
    "student-alice",
    "student-bob",
    "student-eve",
    "student-uuid-alice",
];

fn token_for(label: &str) -> String {
    format!("test-session-{label}")
}

/// Value of the `Cookie` header for the session seeded for `label`.
pub fn cookie_for(label: &str) -> String {
    format!("sid={}", token_for(label))
}

/// Create the owner session (label `admin-user`) and one student account plus session per entry of
/// `STUDENT_LABELS`. `admin` must be the administrator connection of the test database, because
/// inserting other users' `app_users` rows is not something the restricted role may do.
pub async fn seed_sessions(
    admin: PgConnectOptions,
    sessions: &SessionStore,
    owner: Uuid,
) -> Vec<(String, Uuid)> {
    let admin_db = Db::connect(admin, owner, 1)
        .await
        .expect("admin connection");
    let now = stuby_application::util::now();
    let mut seeded = vec![(ADMIN_LABEL.to_owned(), owner)];
    for label in STUDENT_LABELS {
        let id = parse_or_deterministic_uuid(label);
        admin_db
            .run(
                "INSERT INTO app_users (id, label, role, is_admin) \
                 VALUES ($1::uuid, $2, 'student', 0) ON CONFLICT (id) DO NOTHING",
                args![id.to_string(), (*label).to_owned()],
            )
            .await
            .expect("insert student");
        seeded.push(((*label).to_owned(), id));
    }
    for (label, id) in &seeded {
        sessions
            .create(*id, &hash_token(&token_for(label)), now, 3600.0, None)
            .await
            .expect("create session");
    }
    seeded
}
