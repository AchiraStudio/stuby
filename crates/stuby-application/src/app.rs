use std::sync::Arc;

use serde_json::Value;
use stuby_storage::{Db, StorageError, Uuid};
use tokio::sync::Semaphore;

use crate::config::AppConfig;

/// Sink for streaming events (`{"stage": ..}` or `{"chunk": ..}`), used by the SSE routes.
pub type Emit = Arc<dyn Fn(Value) + Send + Sync>;

/// Everything a handler needs. Cheap to clone.
#[derive(Clone)]
pub struct App {
    pub db: Db,
    pub cfg: Arc<AppConfig>,
    pub(crate) job_slots: Arc<Semaphore>,
}

impl App {
    #[must_use]
    pub fn new(db: Db, cfg: AppConfig) -> Self {
        let slots = cfg.job_workers.max(1);
        Self {
            db,
            cfg: Arc::new(cfg),
            job_slots: Arc::new(Semaphore::new(slots)),
        }
    }

    /// Return a handle scoped to `user_id` (isolated SQLite database & files folder in local mode).
    pub async fn for_user(&self, user_id: Uuid) -> Result<Self, StorageError> {
        if user_id == self.db.user_id() {
            return Ok(self.clone());
        }
        let db = self.db.for_user(user_id).await?;
        let mut cfg = (*self.cfg).clone();
        if db.is_local() {
            cfg.files_dir = self.cfg.files_dir.join("users").join(user_id.to_string());
            let _ = tokio::fs::create_dir_all(&cfg.files_dir).await;
        }
        Ok(Self {
            db,
            cfg: Arc::new(cfg),
            job_slots: self.job_slots.clone(),
        })
    }
}
