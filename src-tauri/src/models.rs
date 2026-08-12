use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentRecord {
    pub id: i64,
    pub name: String,
    pub path: String,
    pub extension: String,
    pub kind: String,
    pub mime_type: String,
    pub size: i64,
    pub imported_at: String,
    pub modified_at: String,
    pub status: String,
    pub extracted_text: String,
    pub excerpt: String,
    pub page_count: Option<i64>,
    pub tags: Vec<String>,
    pub suggested_name: String,
    pub suggested_folder: String,
    pub suggestion_reasons: Vec<String>,
    pub confidence: f64,
    pub duplicate_of: Option<i64>,
    pub extraction_method: String,
    pub thumbnail_data_url: Option<String>,
}

#[derive(Debug, Clone)]
pub struct NewDocument {
    pub name: String,
    pub path: String,
    pub extension: String,
    pub kind: String,
    pub mime_type: String,
    pub size: i64,
    pub modified_at: String,
    pub status: String,
    pub extracted_text: String,
    pub excerpt: String,
    pub page_count: Option<i64>,
    pub tags: Vec<String>,
    pub suggested_name: String,
    pub suggested_folder: String,
    pub suggestion_reasons: Vec<String>,
    pub confidence: f64,
    pub duplicate_of: Option<i64>,
    pub extraction_method: String,
    pub content_hash: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityRecord {
    pub id: i64,
    pub document_id: i64,
    pub action: String,
    pub title: String,
    pub detail: String,
    pub from_path: Option<String>,
    pub to_path: Option<String>,
    pub created_at: String,
    pub undone: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub archive_root: String,
    pub inbox_folder: String,
    pub watch_downloads: bool,
    pub local_model: String,
    pub local_model_available: bool,
    pub database_path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveInput {
    pub id: i64,
    pub suggested_name: String,
    pub suggested_folder: String,
    pub tags: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveResult {
    pub document: DocumentRecord,
    pub activity: ActivityRecord,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    #[serde(flatten)]
    pub document: DocumentRecord,
    pub match_excerpt: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewPayload {
    pub kind: String,
    pub data_url: Option<String>,
    pub text: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadCandidate {
    pub path: String,
    pub name: String,
    pub extension: String,
    pub kind: String,
    pub mime_type: String,
    pub size: i64,
    pub modified_at: String,
    pub extraction_capability: String,
    pub default_selected: bool,
    pub note: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadsScanResult {
    pub folder: String,
    pub files: Vec<DownloadCandidate>,
    pub skipped_hidden: u64,
    pub skipped_incomplete: u64,
    pub skipped_imported: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractionResult {
    pub text: String,
    pub page_count: Option<i64>,
    pub method: String,
}
