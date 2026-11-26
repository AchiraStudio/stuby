//! Multi-account local-first user registry and cloud-sync readiness metadata.
//!
//! Stores user credentials (Argon2id hashes), stable UUID identities, sync checkpoints
//! (`sync_state`), and pending local mutation entries (`sync_outbox`) in either SQLite (local-first)
//! or PostgreSQL (Supabase/server).

use serde::Serialize;
use sqlx::{PgPool, Row as _, SqlitePool};
use uuid::Uuid;

use crate::{Db, StorageError};

#[derive(Debug, thiserror::Error)]
pub enum AccountError {
    #[error("Email sudah terdaftar")]
    EmailTaken,
    #[error("{0}")]
    InvalidInput(String),
    #[error(transparent)]
    Storage(#[from] StorageError),
}

fn serialize_uuid<S: serde::Serializer>(id: &Uuid, serializer: S) -> Result<S::Ok, S::Error> {
    serializer.serialize_str(&id.to_string())
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Account {
    #[serde(serialize_with = "serialize_uuid")]
    pub id: Uuid,
    pub email: Option<String>,
    pub display_name: String,
    pub role: String,
    pub is_admin: bool,
    pub cloud_user_id: Option<String>,
    pub sync_status: String,
    pub last_synced_at: Option<f64>,
    pub created_at: f64,
    pub updated_at: Option<f64>,
}

#[derive(Debug, Clone)]
pub struct AccountWithHash {
    pub account: Account,
    pub password_hash: String,
}

#[derive(Debug, Clone)]
pub struct CreateAccountInput {
    pub email: String,
    pub display_name: String,
    pub password_hash: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SyncStatus {
    pub mode: String,
    pub provider: String,
    pub configured: bool,
    pub ready_for_cloud: bool,
    #[serde(serialize_with = "serialize_uuid")]
    pub user_id: Uuid,
    pub cloud_user_id: Option<String>,
    pub status: String,
    pub pending_changes: i64,
    pub last_synced_at: Option<f64>,
    pub last_error: Option<String>,
}

/// Normalize and validate an email address for local/cloud account identity.
pub fn normalize_email(raw: &str) -> Result<String, AccountError> {
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.is_empty() || trimmed.len() > 254 {
        return Err(AccountError::InvalidInput(
            "Alamat email tidak valid".into(),
        ));
    }
    let Some((local, domain)) = trimmed.split_once('@') else {
        return Err(AccountError::InvalidInput(
            "Format email tidak valid".into(),
        ));
    };
    if local.is_empty()
        || domain.len() < 3
        || !domain.contains('.')
        || domain.starts_with('.')
        || domain.ends_with('.')
        || trimmed.chars().any(char::is_whitespace)
    {
        return Err(AccountError::InvalidInput(
            "Format email tidak valid".into(),
        ));
    }
    Ok(trimmed)
}

/// Normalize and validate a display name.
pub fn normalize_display_name(raw: &str) -> Result<String, AccountError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AccountError::InvalidInput("Nama wajib diisi".into()));
    }
    if trimmed.chars().count() > 80 {
        return Err(AccountError::InvalidInput(
            "Nama maksimal 80 karakter".into(),
        ));
    }
    Ok(trimmed.to_owned())
}

#[derive(Clone)]
enum AccountPool {
    Pg(PgPool),
    Sqlite(SqlitePool),
}

#[derive(Clone)]
pub struct AccountStore {
    pool: AccountPool,
}

impl AccountStore {
    #[must_use]
    pub fn from_db(db: &Db) -> Self {
        if let Some(pool) = db.sqlite_pool() {
            Self {
                pool: AccountPool::Sqlite(pool.clone()),
            }
        } else if let Some(pool) = db.pg_pool() {
            Self {
                pool: AccountPool::Pg(pool.clone()),
            }
        } else {
            unreachable!("Db always holds either a PgPool or SqlitePool")
        }
    }

    pub async fn has_registered_accounts(&self) -> Result<bool, StorageError> {
        let count: i64 =
            match &self.pool {
                AccountPool::Sqlite(pool) => sqlx::query_scalar(
                    "SELECT COUNT(*) FROM app_users WHERE email IS NOT NULL AND deleted_at IS NULL",
                )
                .fetch_one(pool)
                .await?,
                AccountPool::Pg(pool) => sqlx::query_scalar(
                    "SELECT COUNT(*) FROM app_users WHERE email IS NOT NULL AND deleted_at IS NULL",
                )
                .fetch_one(pool)
                .await?,
            };
        Ok(count > 0)
    }

    pub async fn create_account(
        &self,
        input: CreateAccountInput,
        now: f64,
    ) -> Result<Account, AccountError> {
        let email = normalize_email(&input.email)?;
        let display_name = normalize_display_name(&input.display_name)?;
        if input.password_hash.trim().is_empty() {
            return Err(AccountError::InvalidInput("Kata sandi tidak valid".into()));
        }

        let is_first = !self.has_registered_accounts().await?;
        let role = if is_first { "admin" } else { "student" };
        let is_admin: i32 = i32::from(is_first);
        let id = Uuid::new_v4();

        match &self.pool {
            AccountPool::Sqlite(pool) => {
                let mut tx = pool.begin().await.map_err(StorageError::from)?;
                let insert = sqlx::query(
                    "INSERT INTO app_users
                     (id, label, email, display_name, password_hash, role, is_admin, sync_status, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'local_only', ?8, ?9)",
                )
                .bind(id.to_string())
                .bind(&display_name)
                .bind(&email)
                .bind(&display_name)
                .bind(&input.password_hash)
                .bind(role)
                .bind(is_admin)
                .bind(now)
                .bind(now)
                .execute(&mut *tx)
                .await;

                if let Err(err) = insert {
                    if is_unique_violation(&err) {
                        return Err(AccountError::EmailTaken);
                    }
                    return Err(StorageError::from(err).into());
                }

                sqlx::query(
                    "INSERT OR IGNORE INTO sync_state (user_id, provider, status, updated_at)
                     VALUES (?1, 'supabase', 'local_only', ?2)",
                )
                .bind(id.to_string())
                .bind(now)
                .execute(&mut *tx)
                .await
                .map_err(StorageError::from)?;

                sqlx::query(
                    "INSERT INTO sync_outbox (user_id, entity_type, entity_id, operation, payload_json, status, created_at, updated_at)
                     VALUES (?1, 'account', ?1, 'upsert', ?2, 'pending', ?3, ?3)",
                )
                .bind(id.to_string())
                .bind(serde_json::json!({ "email": email, "display_name": display_name }).to_string())
                .bind(now)
                .execute(&mut *tx)
                .await
                .map_err(StorageError::from)?;

                tx.commit().await.map_err(StorageError::from)?;
            }
            AccountPool::Pg(pool) => {
                let mut tx = pool.begin().await.map_err(StorageError::from)?;
                let insert = sqlx::query(
                    "INSERT INTO app_users
                     (id, label, email, display_name, password_hash, role, is_admin, sync_status, created_at, updated_at)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, 'local_only', $8, $9)",
                )
                .bind(id)
                .bind(&display_name)
                .bind(&email)
                .bind(&display_name)
                .bind(&input.password_hash)
                .bind(role)
                .bind(is_admin)
                .bind(now)
                .bind(now)
                .execute(&mut *tx)
                .await;

                if let Err(err) = insert {
                    if is_unique_violation(&err) {
                        return Err(AccountError::EmailTaken);
                    }
                    return Err(StorageError::from(err).into());
                }

                sqlx::query(
                    "INSERT INTO sync_state (user_id, provider, status, updated_at)
                     VALUES ($1, 'supabase', 'local_only', $2)
                     ON CONFLICT (user_id) DO NOTHING",
                )
                .bind(id)
                .bind(now)
                .execute(&mut *tx)
                .await
                .map_err(StorageError::from)?;

                sqlx::query(
                    "INSERT INTO sync_outbox (user_id, entity_type, entity_id, operation, payload_json, status, created_at, updated_at)
                     VALUES ($1, 'account', $2, 'upsert', $3, 'pending', $4, $4)",
                )
                .bind(id)
                .bind(id.to_string())
                .bind(sqlx::types::Json(serde_json::json!({
                    "email": email,
                    "display_name": display_name
                })))
                .bind(now)
                .execute(&mut *tx)
                .await
                .map_err(StorageError::from)?;

                tx.commit().await.map_err(StorageError::from)?;
            }
        }

        Ok(Account {
            id,
            email: Some(email),
            display_name,
            role: role.to_owned(),
            is_admin: is_first,
            cloud_user_id: None,
            sync_status: "local_only".to_owned(),
            last_synced_at: None,
            created_at: now,
            updated_at: Some(now),
        })
    }

    pub async fn find_by_email(
        &self,
        raw_email: &str,
    ) -> Result<Option<AccountWithHash>, StorageError> {
        let email = raw_email.trim().to_ascii_lowercase();
        if email.is_empty() {
            return Ok(None);
        }
        match &self.pool {
            AccountPool::Sqlite(pool) => {
                let row = sqlx::query(
                    "SELECT id, label, email, display_name, password_hash, role, is_admin,
                            cloud_user_id, sync_status, last_synced_at, created_at, updated_at
                     FROM app_users
                     WHERE lower(email) = ?1 AND deleted_at IS NULL
                     LIMIT 1",
                )
                .bind(&email)
                .fetch_optional(pool)
                .await?;
                row.map(account_with_hash_from_sqlite).transpose()
            }
            AccountPool::Pg(pool) => {
                let row = sqlx::query(
                    "SELECT id, label, email, display_name, password_hash, role, is_admin,
                            cloud_user_id, sync_status, last_synced_at, created_at, updated_at
                     FROM app_users
                     WHERE lower(email) = $1 AND deleted_at IS NULL
                     LIMIT 1",
                )
                .bind(&email)
                .fetch_optional(pool)
                .await?;
                row.map(account_with_hash_from_pg).transpose()
            }
        }
    }

    pub async fn find_by_id(&self, user_id: Uuid) -> Result<Option<Account>, StorageError> {
        match &self.pool {
            AccountPool::Sqlite(pool) => {
                let row = sqlx::query(
                    "SELECT id, label, email, display_name, role, is_admin,
                            cloud_user_id, sync_status, last_synced_at, created_at, updated_at
                     FROM app_users
                     WHERE id = ?1 AND deleted_at IS NULL
                     LIMIT 1",
                )
                .bind(user_id.to_string())
                .fetch_optional(pool)
                .await?;
                row.map(account_from_sqlite).transpose()
            }
            AccountPool::Pg(pool) => {
                let row = sqlx::query(
                    "SELECT id, label, email, display_name, role, is_admin,
                            cloud_user_id, sync_status, last_synced_at, created_at, updated_at
                     FROM app_users
                     WHERE id = $1 AND deleted_at IS NULL
                     LIMIT 1",
                )
                .bind(user_id)
                .fetch_optional(pool)
                .await?;
                row.map(account_from_pg).transpose()
            }
        }
    }

    pub async fn enqueue_outbox(
        &self,
        user_id: Uuid,
        entity_type: &str,
        entity_id: &str,
        operation: &str,
        payload: Option<&serde_json::Value>,
        now: f64,
    ) -> Result<(), StorageError> {
        match &self.pool {
            AccountPool::Sqlite(pool) => {
                sqlx::query(
                    "INSERT INTO sync_outbox
                     (user_id, entity_type, entity_id, operation, payload_json, status, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, 'pending', ?6, ?6)",
                )
                .bind(user_id.to_string())
                .bind(entity_type)
                .bind(entity_id)
                .bind(operation)
                .bind(payload.map(serde_json::Value::to_string))
                .bind(now)
                .execute(pool)
                .await?;
            }
            AccountPool::Pg(pool) => {
                sqlx::query(
                    "INSERT INTO sync_outbox
                     (user_id, entity_type, entity_id, operation, payload_json, status, created_at, updated_at)
                     VALUES ($1, $2, $3, $4, $5, 'pending', $6, $6)",
                )
                .bind(user_id)
                .bind(entity_type)
                .bind(entity_id)
                .bind(operation)
                .bind(payload.cloned().map(sqlx::types::Json))
                .bind(now)
                .execute(pool)
                .await?;
            }
        }
        Ok(())
    }

    pub async fn sync_status(&self, user_id: Uuid) -> Result<SyncStatus, StorageError> {
        let account = self.find_by_id(user_id).await?;
        let is_local = matches!(self.pool, AccountPool::Sqlite(_));
        let (provider, status, last_synced_at, last_error, pending_changes) = match &self.pool {
            AccountPool::Sqlite(pool) => {
                let state = sqlx::query(
                    "SELECT provider, status, last_synced_at, last_error FROM sync_state WHERE user_id = ?1",
                )
                .bind(user_id.to_string())
                .fetch_optional(pool)
                .await?;
                let pending: i64 = sqlx::query_scalar(
                    "SELECT COUNT(*) FROM sync_outbox WHERE user_id = ?1 AND status = 'pending'",
                )
                .bind(user_id.to_string())
                .fetch_one(pool)
                .await?;
                if let Some(row) = state {
                    (
                        row.try_get::<String, _>("provider")?,
                        row.try_get::<String, _>("status")?,
                        row.try_get::<Option<f64>, _>("last_synced_at")?,
                        row.try_get::<Option<String>, _>("last_error")?,
                        pending,
                    )
                } else {
                    (
                        "supabase".to_owned(),
                        "local_only".to_owned(),
                        None,
                        None,
                        pending,
                    )
                }
            }
            AccountPool::Pg(pool) => {
                let state = sqlx::query(
                    "SELECT provider, status, last_synced_at, last_error FROM sync_state WHERE user_id = $1",
                )
                .bind(user_id)
                .fetch_optional(pool)
                .await?;
                let pending: i64 = sqlx::query_scalar(
                    "SELECT COUNT(*) FROM sync_outbox WHERE user_id = $1 AND status = 'pending'",
                )
                .bind(user_id)
                .fetch_one(pool)
                .await?;
                if let Some(row) = state {
                    (
                        row.try_get::<String, _>("provider")?,
                        row.try_get::<String, _>("status")?,
                        row.try_get::<Option<f64>, _>("last_synced_at")?,
                        row.try_get::<Option<String>, _>("last_error")?,
                        pending,
                    )
                } else {
                    (
                        "supabase".to_owned(),
                        "local_only".to_owned(),
                        None,
                        None,
                        pending,
                    )
                }
            }
        };

        Ok(SyncStatus {
            mode: if is_local { "local_sqlite" } else { "postgres" }.to_owned(),
            provider,
            configured: !is_local,
            ready_for_cloud: true,
            user_id,
            cloud_user_id: account.as_ref().and_then(|a| a.cloud_user_id.clone()),
            status,
            pending_changes,
            last_synced_at: last_synced_at
                .or_else(|| account.as_ref().and_then(|a| a.last_synced_at)),
            last_error,
        })
    }
}

fn is_unique_violation(err: &sqlx::Error) -> bool {
    if let sqlx::Error::Database(db_err) = err {
        if db_err.is_unique_violation() {
            return true;
        }
        let msg = db_err.message();
        return msg.contains("UNIQUE constraint failed")
            || msg.contains("duplicate key value violates unique constraint");
    }
    false
}

fn account_from_sqlite(row: sqlx::sqlite::SqliteRow) -> Result<Account, StorageError> {
    let id_str: String = row.try_get("id")?;
    let id = Uuid::parse_str(&id_str)
        .map_err(|e| StorageError::Other(format!("invalid user uuid {id_str}: {e}")))?;
    let label: String = row.try_get("label")?;
    let display_name: Option<String> = row.try_get("display_name")?;
    let is_admin: i64 = row.try_get("is_admin")?;
    Ok(Account {
        id,
        email: row.try_get("email")?,
        display_name: display_name
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(label),
        role: row.try_get("role")?,
        is_admin: is_admin != 0,
        cloud_user_id: row.try_get("cloud_user_id")?,
        sync_status: row.try_get("sync_status")?,
        last_synced_at: row.try_get("last_synced_at")?,
        created_at: row.try_get("created_at")?,
        updated_at: row.try_get("updated_at")?,
    })
}

fn account_with_hash_from_sqlite(
    row: sqlx::sqlite::SqliteRow,
) -> Result<AccountWithHash, StorageError> {
    let password_hash: String = row
        .try_get::<Option<String>, _>("password_hash")?
        .unwrap_or_default();
    let account = account_from_sqlite(row)?;
    Ok(AccountWithHash {
        account,
        password_hash,
    })
}

fn account_from_pg(row: sqlx::postgres::PgRow) -> Result<Account, StorageError> {
    let label: String = row.try_get("label")?;
    let display_name: Option<String> = row.try_get("display_name")?;
    let is_admin: i32 = row.try_get("is_admin")?;
    let cloud_user_id: Option<Uuid> = row.try_get("cloud_user_id")?;
    Ok(Account {
        id: row.try_get("id")?,
        email: row.try_get("email")?,
        display_name: display_name
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(label),
        role: row.try_get("role")?,
        is_admin: is_admin != 0,
        cloud_user_id: cloud_user_id.map(|u| u.to_string()),
        sync_status: row.try_get("sync_status")?,
        last_synced_at: row.try_get("last_synced_at")?,
        created_at: row.try_get("created_at")?,
        updated_at: row.try_get("updated_at")?,
    })
}

fn account_with_hash_from_pg(row: sqlx::postgres::PgRow) -> Result<AccountWithHash, StorageError> {
    let password_hash: String = row
        .try_get::<Option<String>, _>("password_hash")?
        .unwrap_or_default();
    let account = account_from_pg(row)?;
    Ok(AccountWithHash {
        account,
        password_hash,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn local_accounts_signup_duplicate_and_sync_status() {
        let db = Db::open_local_memory().await.expect("memory db");
        let store = AccountStore::from_db(&db);
        assert!(!store.has_registered_accounts().await.unwrap());

        let alice = store
            .create_account(
                CreateAccountInput {
                    email: "  Alice@Example.COM ".into(),
                    display_name: "Alice".into(),
                    password_hash: "$argon2id$dummy".into(),
                },
                1000.0,
            )
            .await
            .expect("alice signup");
        assert_eq!(alice.email.as_deref(), Some("alice@example.com"));
        assert!(alice.is_admin, "first registered account becomes admin");
        assert!(store.has_registered_accounts().await.unwrap());

        let dup = store
            .create_account(
                CreateAccountInput {
                    email: "alice@example.com".into(),
                    display_name: "Alice 2".into(),
                    password_hash: "$argon2id$dummy".into(),
                },
                1001.0,
            )
            .await
            .unwrap_err();
        assert!(matches!(dup, AccountError::EmailTaken));

        let bob = store
            .create_account(
                CreateAccountInput {
                    email: "bob@example.com".into(),
                    display_name: "Bob".into(),
                    password_hash: "$argon2id$dummy2".into(),
                },
                1002.0,
            )
            .await
            .expect("bob signup");
        assert!(!bob.is_admin);
        assert_ne!(alice.id, bob.id);

        let found = store
            .find_by_email("ALICE@example.com")
            .await
            .unwrap()
            .expect("found");
        assert_eq!(found.account.id, alice.id);
        assert_eq!(found.password_hash, "$argon2id$dummy");

        let sync = store.sync_status(alice.id).await.unwrap();
        assert_eq!(sync.mode, "local_sqlite");
        assert_eq!(sync.provider, "supabase");
        assert!(sync.ready_for_cloud);
        assert_eq!(sync.pending_changes, 1);

        // Per-user SQLite DB isolation
        let alice_db = db.for_user(alice.id).await.expect("alice db");
        let bob_db = db.for_user(bob.id).await.expect("bob db");
        alice_db
            .run(
                "INSERT INTO subjects(name, color, created_at) VALUES ($1, $2, $3)",
                crate::args!["Kalkulus", "#336699", 1005.0],
            )
            .await
            .unwrap();
        let alice_rows = alice_db
            .rows("SELECT name FROM subjects", &[])
            .await
            .unwrap();
        let bob_rows = bob_db.rows("SELECT name FROM subjects", &[]).await.unwrap();
        assert_eq!(alice_rows.len(), 1);
        assert_eq!(bob_rows.len(), 0, "bob must not see alice's subjects");
    }
}
