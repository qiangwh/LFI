use crate::models::*;
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension, Row};
use std::path::PathBuf;

pub struct Database {
    connection: Connection,
    path: PathBuf,
}

impl Database {
    pub fn open(path: PathBuf) -> rusqlite::Result<Self> {
        let connection = Connection::open(&path)?;
        connection.pragma_update(None, "journal_mode", "WAL")?;
        connection.pragma_update(None, "foreign_keys", "ON")?;
        connection.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS documents (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              name TEXT NOT NULL,
              path TEXT NOT NULL,
              extension TEXT NOT NULL DEFAULT '',
              kind TEXT NOT NULL,
              mime_type TEXT NOT NULL,
              size INTEGER NOT NULL,
              imported_at TEXT NOT NULL,
              modified_at TEXT NOT NULL,
              status TEXT NOT NULL,
              extracted_text TEXT NOT NULL DEFAULT '',
              excerpt TEXT NOT NULL DEFAULT '',
              page_count INTEGER,
              tags_json TEXT NOT NULL DEFAULT '[]',
              suggested_name TEXT NOT NULL,
              suggested_folder TEXT NOT NULL,
              suggestion_reasons_json TEXT NOT NULL DEFAULT '[]',
              confidence REAL NOT NULL DEFAULT 0,
              duplicate_of INTEGER,
              extraction_method TEXT NOT NULL DEFAULT '',
              content_hash TEXT NOT NULL,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              FOREIGN KEY(duplicate_of) REFERENCES documents(id)
            );

            CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
            CREATE INDEX IF NOT EXISTS idx_documents_hash ON documents(content_hash);

            CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(
              name,
              suggested_name,
              extracted_text,
              tags,
              folder,
              tokenize='unicode61'
            );

            CREATE TRIGGER IF NOT EXISTS documents_ai AFTER INSERT ON documents BEGIN
              INSERT INTO documents_fts(rowid, name, suggested_name, extracted_text, tags, folder)
              VALUES (new.id, new.name, new.suggested_name, new.extracted_text, new.tags_json, new.suggested_folder);
            END;

            CREATE TRIGGER IF NOT EXISTS documents_ad AFTER DELETE ON documents BEGIN
              DELETE FROM documents_fts WHERE rowid = old.id;
            END;

            CREATE TRIGGER IF NOT EXISTS documents_au AFTER UPDATE ON documents BEGIN
              DELETE FROM documents_fts WHERE rowid = old.id;
              INSERT INTO documents_fts(rowid, name, suggested_name, extracted_text, tags, folder)
              VALUES (new.id, new.name, new.suggested_name, new.extracted_text, new.tags_json, new.suggested_folder);
            END;

            CREATE TABLE IF NOT EXISTS activities (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              document_id INTEGER NOT NULL,
              action TEXT NOT NULL,
              title TEXT NOT NULL,
              detail TEXT NOT NULL,
              from_path TEXT,
              to_path TEXT,
              created_at TEXT NOT NULL,
              undone INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS settings (
              key TEXT PRIMARY KEY,
              value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS folder_preferences (
              signature TEXT NOT NULL,
              folder TEXT NOT NULL,
              use_count INTEGER NOT NULL DEFAULT 1,
              updated_at TEXT NOT NULL,
              last_used_sequence INTEGER NOT NULL DEFAULT 0,
              PRIMARY KEY(signature, folder)
            );

            "#,
        )?;
        let has_sequence = {
            let mut statement = connection.prepare("PRAGMA table_info(folder_preferences)")?;
            let columns = statement.query_map([], |row| row.get::<_, String>(1))?;
            let found = columns
                .filter_map(Result::ok)
                .any(|name| name == "last_used_sequence");
            found
        };
        if !has_sequence {
            connection.execute(
                "ALTER TABLE folder_preferences ADD COLUMN last_used_sequence INTEGER NOT NULL DEFAULT 0",
                [],
            )?;
        }
        connection.execute(
            "CREATE INDEX IF NOT EXISTS idx_folder_preferences_signature ON folder_preferences(signature, last_used_sequence DESC)",
            [],
        )?;
        Ok(Self { connection, path })
    }

    fn row_to_document(row: &Row<'_>) -> rusqlite::Result<DocumentRecord> {
        let tags_json: String = row.get("tags_json")?;
        let reasons_json: String = row.get("suggestion_reasons_json")?;
        Ok(DocumentRecord {
            id: row.get("id")?,
            name: row.get("name")?,
            path: row.get("path")?,
            extension: row.get("extension")?,
            kind: row.get("kind")?,
            mime_type: row.get("mime_type")?,
            size: row.get("size")?,
            imported_at: row.get("imported_at")?,
            modified_at: row.get("modified_at")?,
            status: row.get("status")?,
            extracted_text: row.get("extracted_text")?,
            excerpt: row.get("excerpt")?,
            page_count: row.get("page_count")?,
            tags: serde_json::from_str(&tags_json).unwrap_or_default(),
            suggested_name: row.get("suggested_name")?,
            suggested_folder: row.get("suggested_folder")?,
            suggestion_reasons: serde_json::from_str(&reasons_json).unwrap_or_default(),
            confidence: row.get("confidence")?,
            duplicate_of: row.get("duplicate_of")?,
            extraction_method: row.get("extraction_method")?,
            thumbnail_data_url: None,
        })
    }

    pub fn list_documents(&self, status: Option<&str>) -> rusqlite::Result<Vec<DocumentRecord>> {
        let mut documents = Vec::new();
        if let Some(status) = status {
            let mut statement = self.connection.prepare("SELECT * FROM documents WHERE status = ?1 ORDER BY imported_at DESC")?;
            for row in statement.query_map([status], Self::row_to_document)? { documents.push(row?); }
        } else {
            let mut statement = self.connection.prepare("SELECT * FROM documents ORDER BY imported_at DESC")?;
            for row in statement.query_map([], Self::row_to_document)? { documents.push(row?); }
        }
        Ok(documents)
    }

    pub fn get_document(&self, id: i64) -> rusqlite::Result<Option<DocumentRecord>> {
        self.connection.query_row("SELECT * FROM documents WHERE id = ?1", [id], Self::row_to_document).optional()
    }

    pub fn find_by_hash(&self, hash: &str) -> rusqlite::Result<Option<DocumentRecord>> {
        self.connection.query_row(
            "SELECT * FROM documents WHERE content_hash = ?1 ORDER BY CASE WHEN status = 'archived' THEN 0 ELSE 1 END, id DESC LIMIT 1",
            [hash],
            Self::row_to_document,
        ).optional()
    }

    pub fn find_by_path(&self, path: &str) -> rusqlite::Result<Option<DocumentRecord>> {
        self.connection.query_row(
            "SELECT * FROM documents WHERE path = ?1 ORDER BY id DESC LIMIT 1",
            [path],
            Self::row_to_document,
        ).optional()
    }

    pub fn preferred_folder(&self, signature: &str) -> rusqlite::Result<Option<(String, i64)>> {
        self.connection.query_row(
            "SELECT folder, use_count FROM folder_preferences WHERE signature = ?1 ORDER BY last_used_sequence DESC, rowid DESC LIMIT 1",
            [signature],
            |row| Ok((row.get(0)?, row.get(1)?)),
        ).optional()
    }

    #[cfg(test)]
    pub fn record_folder_preference_for_test(&mut self, signature: &str, folder: &str) -> rusqlite::Result<()> {
        let transaction = self.connection.transaction()?;
        Self::record_folder_preference(&transaction, signature, folder, &Utc::now().to_rfc3339())?;
        transaction.commit()
    }

    fn record_folder_preference(
        transaction: &rusqlite::Transaction<'_>,
        signature: &str,
        folder: &str,
        now: &str,
    ) -> rusqlite::Result<()> {
        transaction.execute(
            r#"INSERT INTO folder_preferences (signature, folder, use_count, updated_at, last_used_sequence)
               VALUES (?1, ?2, 1, ?3, COALESCE((SELECT MAX(last_used_sequence) + 1 FROM folder_preferences), 1))
               ON CONFLICT(signature, folder) DO UPDATE SET
                 use_count = folder_preferences.use_count + 1,
                 updated_at = excluded.updated_at,
                 last_used_sequence = COALESCE((SELECT MAX(last_used_sequence) + 1 FROM folder_preferences), 1)"#,
            params![signature, folder, now],
        )?;
        Ok(())
    }

    pub fn insert_document(&mut self, document: NewDocument) -> rusqlite::Result<DocumentRecord> {
        let now = Utc::now().to_rfc3339();
        self.connection.execute(
            r#"INSERT INTO documents (
                name, path, extension, kind, mime_type, size, imported_at, modified_at, status,
                extracted_text, excerpt, page_count, tags_json, suggested_name, suggested_folder,
                suggestion_reasons_json, confidence, duplicate_of, extraction_method, content_hash,
                created_at, updated_at
              ) VALUES (
                ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16,
                ?17, ?18, ?19, ?20, ?21, ?22
              )"#,
            params![
                document.name,
                document.path,
                document.extension,
                document.kind,
                document.mime_type,
                document.size,
                now,
                document.modified_at,
                document.status,
                document.extracted_text,
                document.excerpt,
                document.page_count,
                serde_json::to_string(&document.tags).unwrap_or_else(|_| "[]".into()),
                document.suggested_name,
                document.suggested_folder,
                serde_json::to_string(&document.suggestion_reasons).unwrap_or_else(|_| "[]".into()),
                document.confidence,
                document.duplicate_of,
                document.extraction_method,
                document.content_hash,
                now,
                now,
            ],
        )?;
        self.get_document(self.connection.last_insert_rowid())?.ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    pub fn mark_archived(&mut self, id: i64, name: &str, folder: &str, tags: &[String], path: &str) -> rusqlite::Result<DocumentRecord> {
        self.connection.execute(
            "UPDATE documents SET status = 'archived', suggested_name = ?2, suggested_folder = ?3, tags_json = ?4, path = ?5, updated_at = ?6 WHERE id = ?1",
            params![id, name, folder, serde_json::to_string(tags).unwrap_or_else(|_| "[]".into()), path, Utc::now().to_rfc3339()],
        )?;
        self.get_document(id)?.ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    pub fn finalize_archive(
        &mut self,
        id: i64,
        preference_signature: &str,
        name: &str,
        folder: &str,
        tags: &[String],
        old_path: &str,
        new_path: &str,
    ) -> rusqlite::Result<(DocumentRecord, ActivityRecord)> {
        let transaction = self.connection.transaction()?;
        let now = Utc::now().to_rfc3339();
        transaction.execute(
            "UPDATE documents SET status = 'archived', suggested_name = ?2, suggested_folder = ?3, tags_json = ?4, path = ?5, updated_at = ?6 WHERE id = ?1",
            params![id, name, folder, serde_json::to_string(tags).unwrap_or_else(|_| "[]".into()), new_path, now],
        )?;
        let title = format!("已归档 {}", name);
        let detail = format!("重命名并移动到 {}", folder);
        transaction.execute(
            "INSERT INTO activities (document_id, action, title, detail, from_path, to_path, created_at, undone) VALUES (?1, 'archived', ?2, ?3, ?4, ?5, ?6, 0)",
            params![id, title, detail, old_path, new_path, now],
        )?;
        let activity_id = transaction.last_insert_rowid();
        Self::record_folder_preference(&transaction, preference_signature, folder, &now)?;
        let document = transaction.query_row("SELECT * FROM documents WHERE id = ?1", [id], Self::row_to_document)?;
        let activity = transaction.query_row("SELECT * FROM activities WHERE id = ?1", [activity_id], Self::row_to_activity)?;
        transaction.commit()?;
        Ok((document, activity))
    }

    pub fn mark_pending(&mut self, id: i64, path: &str) -> rusqlite::Result<DocumentRecord> {
        self.connection.execute(
            "UPDATE documents SET status = 'pending', path = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, path, Utc::now().to_rfc3339()],
        )?;
        self.get_document(id)?.ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    pub fn finalize_undo(&mut self, activity: &ActivityRecord, restored_path: &str) -> rusqlite::Result<DocumentRecord> {
        let transaction = self.connection.transaction()?;
        let now = Utc::now().to_rfc3339();
        transaction.execute(
            "UPDATE documents SET status = 'pending', path = ?2, updated_at = ?3 WHERE id = ?1",
            params![activity.document_id, restored_path, now],
        )?;
        transaction.execute("UPDATE activities SET undone = 1 WHERE id = ?1", [activity.id])?;
        let document = transaction.query_row(
            "SELECT * FROM documents WHERE id = ?1",
            [activity.document_id],
            Self::row_to_document,
        )?;
        transaction.execute(
            "INSERT INTO activities (document_id, action, title, detail, from_path, to_path, created_at, undone) VALUES (?1, 'undone', ?2, '文件已回到收件箱', ?3, ?4, ?5, 0)",
            params![
                document.id,
                format!("已撤销 {}", document.suggested_name),
                activity.to_path.as_deref(),
                restored_path,
                now,
            ],
        )?;
        transaction.commit()?;
        Ok(document)
    }

    pub fn keep_duplicate(&mut self, id: i64) -> rusqlite::Result<DocumentRecord> {
        self.connection.execute(
            "UPDATE documents SET status = 'pending', duplicate_of = NULL, updated_at = ?2 WHERE id = ?1",
            params![id, Utc::now().to_rfc3339()],
        )?;
        self.get_document(id)?.ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    pub fn delete_document(&mut self, id: i64) -> rusqlite::Result<()> {
        self.connection.execute("DELETE FROM documents WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn insert_activity(&mut self, document_id: i64, action: &str, title: &str, detail: &str, from_path: Option<&str>, to_path: Option<&str>) -> rusqlite::Result<ActivityRecord> {
        let created_at = Utc::now().to_rfc3339();
        self.connection.execute(
            "INSERT INTO activities (document_id, action, title, detail, from_path, to_path, created_at, undone) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0)",
            params![document_id, action, title, detail, from_path, to_path, created_at],
        )?;
        self.get_activity(self.connection.last_insert_rowid())?.ok_or(rusqlite::Error::QueryReturnedNoRows)
    }

    fn row_to_activity(row: &Row<'_>) -> rusqlite::Result<ActivityRecord> {
        Ok(ActivityRecord {
            id: row.get("id")?,
            document_id: row.get("document_id")?,
            action: row.get("action")?,
            title: row.get("title")?,
            detail: row.get("detail")?,
            from_path: row.get("from_path")?,
            to_path: row.get("to_path")?,
            created_at: row.get("created_at")?,
            undone: row.get::<_, i64>("undone")? != 0,
        })
    }

    pub fn list_activities(&self) -> rusqlite::Result<Vec<ActivityRecord>> {
        let mut statement = self.connection.prepare("SELECT * FROM activities ORDER BY created_at DESC, id DESC")?;
        let mut activities = Vec::new();
        for row in statement.query_map([], Self::row_to_activity)? { activities.push(row?); }
        Ok(activities)
    }

    pub fn get_activity(&self, id: i64) -> rusqlite::Result<Option<ActivityRecord>> {
        self.connection.query_row("SELECT * FROM activities WHERE id = ?1", [id], Self::row_to_activity).optional()
    }

    pub fn mark_activity_undone(&mut self, id: i64) -> rusqlite::Result<()> {
        self.connection.execute("UPDATE activities SET undone = 1 WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn search_documents(&self, query: &str) -> rusqlite::Result<Vec<SearchHit>> {
        let tokens = query.split_whitespace().filter(|token| !token.is_empty()).map(|token| format!("\"{}\"*", token.replace('"', "\"\""))).collect::<Vec<_>>();
        if tokens.is_empty() { return Ok(Vec::new()); }
        let fts_query = tokens.join(" AND ");
        let mut statement = self.connection.prepare(
            r#"SELECT d.*, snippet(documents_fts, 2, '【', '】', '…', 18) AS match_excerpt
               FROM documents_fts
               JOIN documents d ON d.id = documents_fts.rowid
               WHERE documents_fts MATCH ?1
               ORDER BY bm25(documents_fts), d.imported_at DESC
               LIMIT 80"#,
        )?;
        let mut hits = Vec::new();
        let rows = statement.query_map([fts_query], |row| {
            let document = Self::row_to_document(row)?;
            let match_excerpt: Option<String> = row.get("match_excerpt")?;
            Ok(SearchHit { document, match_excerpt })
        })?;
        for row in rows { hits.push(row?); }
        if hits.is_empty() {
            let pattern = format!("%{}%", query.trim());
            let mut fallback = self.connection.prepare(
                "SELECT * FROM documents WHERE name LIKE ?1 OR suggested_name LIKE ?1 OR extracted_text LIKE ?1 OR tags_json LIKE ?1 OR suggested_folder LIKE ?1 ORDER BY imported_at DESC LIMIT 80",
            )?;
            for row in fallback.query_map([pattern], |row| {
                Ok(SearchHit { document: Self::row_to_document(row)?, match_excerpt: None })
            })? { hits.push(row?); }
        }
        Ok(hits)
    }

    fn get_setting(&self, key: &str) -> rusqlite::Result<Option<String>> {
        self.connection.query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| row.get(0)).optional()
    }

    fn set_setting(&mut self, key: &str, value: &str) -> rusqlite::Result<()> {
        self.connection.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [key, value],
        )?;
        Ok(())
    }

    pub fn get_settings(&mut self) -> rusqlite::Result<AppSettings> {
        let default_root = dirs::document_dir().unwrap_or_else(|| PathBuf::from(".")).join("收件夹归档").to_string_lossy().to_string();
        let default_inbox = dirs::download_dir().unwrap_or_else(|| PathBuf::from(".")).to_string_lossy().to_string();
        let archive_root = self.get_setting("archive_root")?.unwrap_or(default_root);
        let inbox_folder = self.get_setting("inbox_folder")?.unwrap_or(default_inbox);
        let watch_downloads = self.get_setting("watch_downloads")?.map(|value| value == "true").unwrap_or(false);
        let local_model = self.get_setting("local_model")?.unwrap_or_else(|| "qwen2.5:3b".into());
        let local_model_available = self.get_setting("local_model_available")?.map(|value| value == "true").unwrap_or(false);
        Ok(AppSettings {
            archive_root,
            inbox_folder,
            watch_downloads,
            local_model,
            local_model_available,
            database_path: self.path.to_string_lossy().to_string(),
        })
    }

    pub fn save_settings(&mut self, settings: &AppSettings) -> rusqlite::Result<()> {
        self.set_setting("archive_root", &settings.archive_root)?;
        self.set_setting("inbox_folder", &settings.inbox_folder)?;
        self.set_setting("watch_downloads", if settings.watch_downloads { "true" } else { "false" })?;
        self.set_setting("local_model", &settings.local_model)?;
        self.set_setting("local_model_available", if settings.local_model_available { "true" } else { "false" })?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn learns_latest_folder_and_counts_repeats() {
        let mut database = Database::open(PathBuf::from(":memory:")).unwrap();
        database.record_folder_preference_for_test("kind:pdf|tags:发票|财务", "财务/发票/2026").unwrap();
        database.record_folder_preference_for_test("kind:pdf|tags:发票|财务", "报销/云服务/2026").unwrap();
        assert_eq!(
            database.preferred_folder("kind:pdf|tags:发票|财务").unwrap(),
            Some(("报销/云服务/2026".into(), 1)),
        );

        database.record_folder_preference_for_test("kind:pdf|tags:发票|财务", "报销/云服务/2026").unwrap();
        assert_eq!(
            database.preferred_folder("kind:pdf|tags:发票|财务").unwrap(),
            Some(("报销/云服务/2026".into(), 2)),
        );
    }
}
