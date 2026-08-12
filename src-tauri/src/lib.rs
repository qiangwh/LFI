mod database;
mod models;
mod suggestions;
mod watcher;

use crate::{
    database::Database,
    models::*,
    watcher::{is_download_candidate, DownloadSnapshot, DownloadsWatcher},
};
use base64::{engine::general_purpose::STANDARD, Engine};
use chrono::Utc;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    ffi::{CStr, CString},
    fs,
    io::Read,
    os::raw::{c_char, c_int},
    path::{Path, PathBuf},
    process::Command,
    sync::Mutex,
    thread,
    time::Duration,
};
use tauri::{AppHandle, Manager, State};

struct AppState {
    database: Mutex<Database>,
    dropped_paths: Mutex<Vec<String>>,
    watched_import_count: Mutex<u64>,
}

fn command_error(error: impl std::fmt::Display) -> String {
    error.to_string()
}

#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn FileInboxPickPaths(
        directories: c_int,
        multiple: c_int,
        title: *const c_char,
        prompt: *const c_char,
    ) -> *mut c_char;
    fn FileInboxFreeString(value: *mut c_char);
}

#[cfg(target_os = "macos")]
async fn native_pick_paths(
    app: &AppHandle,
    directories: bool,
    multiple: bool,
    title: &str,
    prompt: &str,
) -> Result<Vec<String>, String> {
    let title = CString::new(title).map_err(command_error)?;
    let prompt = CString::new(prompt).map_err(command_error)?;
    let (sender, mut receiver) = tauri::async_runtime::channel(1);

    app.run_on_main_thread(move || {
        let result = unsafe {
            let raw = FileInboxPickPaths(
                c_int::from(directories),
                c_int::from(multiple),
                title.as_ptr(),
                prompt.as_ptr(),
            );
            if raw.is_null() {
                Err("原生文件选择器未能返回结果。".to_string())
            } else {
                let json = CStr::from_ptr(raw).to_string_lossy().into_owned();
                FileInboxFreeString(raw);
                serde_json::from_str::<Vec<String>>(&json).map_err(command_error)
            }
        };
        let _ = sender.blocking_send(result);
    })
    .map_err(command_error)?;

    receiver
        .recv()
        .await
        .ok_or_else(|| "文件选择器意外关闭，请重试。".to_string())?
}

#[tauri::command]
fn list_documents(state: State<AppState>, status: Option<String>) -> Result<Vec<DocumentRecord>, String> {
    state.database.lock().map_err(command_error)?.list_documents(status.as_deref()).map_err(command_error)
}

#[tauri::command]
fn list_activities(state: State<AppState>) -> Result<Vec<ActivityRecord>, String> {
    state.database.lock().map_err(command_error)?.list_activities().map_err(command_error)
}

#[tauri::command]
fn get_settings(state: State<AppState>) -> Result<AppSettings, String> {
    let mut database = state.database.lock().map_err(command_error)?;
    database.get_settings().map_err(command_error)
}

#[tauri::command]
fn save_settings(state: State<AppState>, settings: AppSettings) -> Result<AppSettings, String> {
    let mut database = state.database.lock().map_err(command_error)?;
    database.save_settings(&settings).map_err(command_error)?;
    Ok(settings)
}

#[tauri::command]
async fn choose_files(app: AppHandle) -> Result<Vec<String>, String> {
    #[cfg(target_os = "macos")]
    {
        return native_pick_paths(&app, false, true, "加入收件箱", "加入").await;
    }
    #[cfg(not(target_os = "macos"))]
    { Ok(Vec::new()) }
}

async fn choose_folder_with_title(app: &AppHandle, title: &str) -> Result<Option<String>, String> {
    #[cfg(target_os = "macos")]
    {
        return Ok(native_pick_paths(app, true, false, title, "选择").await?
            .into_iter()
            .next());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, title);
        Ok(None)
    }
}

#[tauri::command]
async fn choose_archive_folder(app: AppHandle) -> Result<Option<String>, String> {
    choose_folder_with_title(&app, "选择归档根目录").await
}

#[tauri::command]
async fn choose_inbox_folder(app: AppHandle, state: State<'_, AppState>) -> Result<Option<String>, String> {
    let Some(path) = choose_folder_with_title(&app, "选择要扫描的文件夹").await? else {
        return Ok(None);
    };
    let folder = PathBuf::from(&path);
    fs::read_dir(&folder).map_err(|error| format!("无法读取所选文件夹：{}", error))?;
    let mut database = state.database.lock().map_err(command_error)?;
    let mut settings = database.get_settings().map_err(command_error)?;
    settings.inbox_folder = path.clone();
    database.save_settings(&settings).map_err(command_error)?;
    Ok(Some(path))
}

fn can_extract_content(extension: &str) -> bool {
    extension == ".pdf" || kind_of(extension) == "image" || is_text_extension(extension)
}

#[tauri::command]
fn scan_downloads(state: State<AppState>) -> Result<DownloadsScanResult, String> {
    let mut database = state.database.lock().map_err(command_error)?;
    let settings = database.get_settings().map_err(command_error)?;
    let inbox_folder = shellexpand_path(&settings.inbox_folder);
    let entries = fs::read_dir(&inbox_folder).map_err(|error| {
        format!(
            "无法读取“{}”：{}。请点击“选择文件夹”重新授权。",
            inbox_folder.display(),
            error,
        )
    })?;
    let mut files = Vec::new();
    let mut skipped_hidden = 0_u64;
    let mut skipped_incomplete = 0_u64;
    let mut skipped_imported = 0_u64;

    for entry in entries.filter_map(Result::ok) {
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else { continue; };
        if !file_type.is_file() { continue; }

        let name = path.file_name().and_then(|value| value.to_str()).unwrap_or("未命名文件").to_string();
        if name.starts_with('.') {
            skipped_hidden += 1;
            continue;
        }
        if !is_download_candidate(&path) {
            skipped_incomplete += 1;
            continue;
        }

        let raw_path = path.to_string_lossy().to_string();
        if database.find_by_path(&raw_path).map_err(command_error)?.is_some() {
            skipped_imported += 1;
            continue;
        }

        let Ok(metadata) = entry.metadata() else { continue; };
        let extension = extension_of(&path);
        let extractable = can_extract_content(&extension);
        let modified = metadata.modified().unwrap_or(std::time::UNIX_EPOCH);
        let modified_at = chrono::DateTime::<Utc>::from(modified).to_rfc3339();
        files.push((
            modified,
            DownloadCandidate {
                path: raw_path,
                name,
                extension: extension.clone(),
                kind: kind_of(&extension).into(),
                mime_type: mime_of(&extension).into(),
                size: i64::try_from(metadata.len()).unwrap_or(i64::MAX),
                modified_at,
                extraction_capability: if extractable { "content" } else { "metadata" }.into(),
                default_selected: extractable,
                note: if extractable {
                    match kind_of(&extension) {
                        "pdf" => "可读取 PDF 文字；扫描件会尝试本地 OCR".into(),
                        "image" => "可使用 Apple Vision 在本机识别文字".into(),
                        _ => "可在本机读取并建立全文索引".into(),
                    }
                } else {
                    "当前只会索引文件名、类型和大小，默认不勾选".into()
                },
            },
        ));
    }

    files.sort_by(|(left_time, left), (right_time, right)| {
        right_time.cmp(left_time).then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
    });

    Ok(DownloadsScanResult {
        folder: inbox_folder.to_string_lossy().to_string(),
        files: files.into_iter().map(|(_, candidate)| candidate).collect(),
        skipped_hidden,
        skipped_incomplete,
        skipped_imported,
    })
}

#[tauri::command]
fn take_dropped_paths(state: State<AppState>) -> Result<Vec<String>, String> {
    let mut queue = state.dropped_paths.lock().map_err(command_error)?;
    Ok(std::mem::take(&mut *queue))
}

#[tauri::command]
fn take_watched_import_count(state: State<AppState>) -> Result<u64, String> {
    let mut count = state.watched_import_count.lock().map_err(command_error)?;
    Ok(std::mem::take(&mut *count))
}

fn extractor_path(app: &AppHandle) -> Result<PathBuf, String> {
    let name = if cfg!(target_arch = "aarch64") {
        "file-inbox-extractor-aarch64-apple-darwin"
    } else {
        "file-inbox-extractor-x86_64-apple-darwin"
    };
    let candidates = [
        app.path().resource_dir().map_err(command_error)?.join("binaries").join(name),
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries").join(name),
    ];
    candidates.into_iter().find(|path| path.exists()).ok_or_else(|| "找不到本地 OCR 提取器。请先运行 scripts/build-native.sh。".into())
}

fn extract_file(app: &AppHandle, path: &Path) -> ExtractionResult {
    #[cfg(target_os = "macos")]
    {
        if let Ok(binary) = extractor_path(app) {
            if let Ok(output) = Command::new(binary).arg(path).output() {
                if output.status.success() {
                    if let Ok(result) = serde_json::from_slice::<ExtractionResult>(&output.stdout) {
                        return result;
                    }
                }
            }
        }
    }

    let extension = extension_of(path);
    if is_text_extension(&extension) {
        if let Ok(text) = fs::read_to_string(path) {
            return ExtractionResult { text, page_count: None, method: "本地文本读取".into() };
        }
    }
    ExtractionResult { text: String::new(), page_count: None, method: "仅索引文件信息".into() }
}

fn file_hash(path: &Path) -> Result<String, String> {
    let mut file = fs::File::open(path).map_err(command_error)?;
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer).map_err(command_error)?;
        if read == 0 { break; }
        hasher.update(&buffer[..read]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

fn extension_of(path: &Path) -> String {
    path.extension().and_then(|value| value.to_str()).map(|value| format!(".{}", value.to_lowercase())).unwrap_or_default()
}

fn is_text_extension(extension: &str) -> bool {
    matches!(extension, ".txt" | ".md" | ".json" | ".csv" | ".log" | ".ts" | ".tsx" | ".js" | ".py" | ".rs" | ".go" | ".java" | ".yaml" | ".yml")
}

fn kind_of(extension: &str) -> &'static str {
    match extension {
        ".pdf" => "pdf",
        ".png" | ".jpg" | ".jpeg" | ".webp" | ".heic" | ".heif" | ".tif" | ".tiff" | ".bmp" => "image",
        ".txt" | ".md" | ".json" | ".csv" | ".log" | ".ts" | ".tsx" | ".js" | ".py" | ".rs" | ".go" | ".java" | ".yaml" | ".yml" => "text",
        ".zip" | ".rar" | ".7z" | ".tar" | ".gz" => "archive",
        _ => "other",
    }
}

fn mime_of(extension: &str) -> &'static str {
    match extension {
        ".pdf" => "application/pdf",
        ".png" => "image/png",
        ".jpg" | ".jpeg" => "image/jpeg",
        ".webp" => "image/webp",
        ".heic" | ".heif" => "image/heic",
        ".txt" | ".md" | ".log" => "text/plain",
        ".json" => "application/json",
        _ => "application/octet-stream",
    }
}

fn try_ollama_suggestion(settings: &AppSettings, file_name: &str, text: &str) -> Option<suggestions::Suggestion> {
    if !settings.local_model_available || text.trim().is_empty() { return None; }
    let client = reqwest::blocking::Client::builder().timeout(Duration::from_secs(8)).build().ok()?;
    let sample: String = text.chars().take(4000).collect();
    let prompt = format!(
        "你是本地文件整理助手。只返回 JSON，不要 Markdown。字段为 suggestedName、folder、tags、reasons、confidence。文件名必须保留原扩展名，目录使用相对路径。文件名：{}\n内容：{}",
        file_name, sample
    );
    let response: Value = client.post("http://127.0.0.1:11434/api/generate")
        .json(&serde_json::json!({"model": settings.local_model, "prompt": prompt, "stream": false, "format": "json"}))
        .send().ok()?.json().ok()?;
    let body = response.get("response")?.as_str()?;
    let value: Value = serde_json::from_str(body).ok()?;
    let name = value.get("suggestedName")?.as_str()?.trim().to_string();
    let folder = value.get("folder")?.as_str()?.trim().to_string();
    if name.is_empty() || folder.is_empty() || name.contains('/') || folder.starts_with('/') || folder.contains("..") { return None; }
    let tags = value.get("tags")?.as_array()?.iter().filter_map(|item| item.as_str().map(str::to_owned)).take(6).collect::<Vec<_>>();
    let reasons = value.get("reasons")?.as_array()?.iter().filter_map(|item| item.as_str().map(str::to_owned)).take(4).collect::<Vec<_>>();
    Some(suggestions::Suggestion {
        suggested_name: name,
        folder,
        tags,
        reasons,
        confidence: value.get("confidence").and_then(Value::as_f64).unwrap_or(0.78).clamp(0.0, 0.96),
    })
}

fn preference_signature(kind: &str, tags: &[String]) -> String {
    let mut normalized = tags.iter()
        .map(|tag| tag.trim().to_lowercase())
        .filter(|tag| !tag.is_empty() && tag != "待分类")
        .collect::<Vec<_>>();
    normalized.sort();
    normalized.dedup();
    if normalized.is_empty() {
        format!("kind:{}", kind)
    } else {
        format!("kind:{}|tags:{}", kind, normalized.join("|"))
    }
}

fn apply_folder_preference(database: &Database, kind: &str, suggestion: &mut suggestions::Suggestion) -> Result<(), String> {
    let signature = preference_signature(kind, &suggestion.tags);
    let Some((folder, use_count)) = database.preferred_folder(&signature).map_err(command_error)? else {
        return Ok(());
    };
    if folder == suggestion.folder { return Ok(()); }
    suggestion.folder = folder.clone();
    suggestion.reasons.push(if use_count > 1 {
        format!("你已 {} 次将同类文件归入“{}”", use_count, folder)
    } else {
        format!("上次你将同类文件归入“{}”", folder)
    });
    suggestion.confidence = (suggestion.confidence + 0.04).min(0.96);
    Ok(())
}

fn import_paths(app: &AppHandle, database: &mut Database, paths: Vec<String>, probe_local_model: bool) -> Result<Vec<DocumentRecord>, String> {
    let mut imported = Vec::new();
    let mut settings = database.get_settings().map_err(command_error)?;
    if probe_local_model {
        settings.local_model_available = reqwest::blocking::Client::builder()
            .timeout(Duration::from_millis(450))
            .build().ok()
            .and_then(|client| client.get("http://127.0.0.1:11434/api/tags").send().ok())
            .map(|response| response.status().is_success())
            .unwrap_or(false);
        database.save_settings(&settings).map_err(command_error)?;
    }

    for raw_path in paths {
        let path = PathBuf::from(&raw_path);
        if !path.is_file() { continue; }
        if database.find_by_path(&raw_path).map_err(command_error)?.is_some() { continue; }
        let metadata = fs::metadata(&path).map_err(command_error)?;
        let name = path.file_name().and_then(|value| value.to_str()).unwrap_or("未命名文件").to_string();
        let extension = extension_of(&path);
        let kind = kind_of(&extension).to_string();
        let mime_type = mime_of(&extension).to_string();
        let hash = file_hash(&path)?;
        let duplicate = database.find_by_hash(&hash).map_err(command_error)?;
        let extraction = extract_file(app, &path);
        let modified_at = metadata.modified().ok().map(chrono::DateTime::<Utc>::from).unwrap_or_else(Utc::now).to_rfc3339();
        let local = suggestions::create_suggestion(&name, &extraction.text, &modified_at);
        let mut suggestion = if local.confidence < 0.72 {
            try_ollama_suggestion(&settings, &name, &extraction.text).unwrap_or(local)
        } else { local };
        apply_folder_preference(database, &kind, &mut suggestion)?;
        let status = if duplicate.is_some() { "duplicate" } else { "pending" };
        let mut reasons = suggestion.reasons;
        if duplicate.is_some() { reasons.push("内容与已归档或已导入文件完全相同".into()); }
        let excerpt: String = extraction.text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(180).collect();
        let record = NewDocument {
            name,
            path: raw_path,
            extension,
            kind,
            mime_type,
            size: metadata.len() as i64,
            modified_at,
            status: status.into(),
            extracted_text: extraction.text,
            excerpt: if excerpt.is_empty() { "已索引文件信息，暂未提取到可搜索文字。".into() } else { excerpt },
            page_count: extraction.page_count,
            tags: suggestion.tags,
            suggested_name: suggestion.suggested_name,
            suggested_folder: suggestion.folder,
            suggestion_reasons: reasons,
            confidence: if duplicate.is_some() { 0.98 } else { suggestion.confidence },
            duplicate_of: duplicate.map(|item| item.id),
            extraction_method: extraction.method,
            content_hash: hash,
        };
        let saved = database.insert_document(record).map_err(command_error)?;
        database.insert_activity(saved.id, "imported", &format!("已导入 {}", saved.name), "文件已加入待处理队列", None, None).map_err(command_error)?;
        imported.push(saved);
    }
    Ok(imported)
}

#[tauri::command]
fn import_files(app: AppHandle, state: State<AppState>, paths: Vec<String>) -> Result<Vec<DocumentRecord>, String> {
    let mut database = state.database.lock().map_err(command_error)?;
    import_paths(&app, &mut database, paths, true)
}

fn safe_relative_folder(value: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(value.trim());
    if path.is_absolute() || path.components().any(|part| matches!(part, std::path::Component::ParentDir)) {
        return Err("归档位置必须是安全的相对路径。".into());
    }
    Ok(path)
}

fn safe_file_name(value: &str) -> Result<String, String> {
    let value = value.trim();
    if value.is_empty() || value == "." || value == ".." || value.contains('/') || value.contains('\\') {
        return Err("文件名不能为空，也不能包含路径分隔符。".into());
    }
    Ok(value.into())
}

fn unique_destination(folder: &Path, name: &str) -> Result<PathBuf, String> {
    let candidate = folder.join(name);
    if !candidate.exists() { return Ok(candidate); }
    let source = Path::new(name);
    let stem = source.file_stem().and_then(|value| value.to_str()).unwrap_or(name);
    let extension = source.extension().and_then(|value| value.to_str());
    for index in 2..10_000 {
        let next_name = match extension {
            Some(ext) => format!("{}-{}.{}", stem, index, ext),
            None => format!("{}-{}", stem, index),
        };
        let next = folder.join(next_name);
        if !next.exists() { return Ok(next); }
    }
    Err("同一目录中存在过多同名文件，请修改建议文件名后重试。".into())
}

fn move_file_safely(source: &Path, destination: &Path) -> Result<(), String> {
    match fs::rename(source, destination) {
        Ok(()) => Ok(()),
        Err(_) => {
            fs::copy(source, destination).map_err(command_error)?;
            if let Err(error) = fs::remove_file(source) {
                let _ = fs::remove_file(destination);
                return Err(format!("复制完成后无法移除原文件，已回滚目标副本：{}", error));
            }
            Ok(())
        }
    }
}

#[tauri::command]
fn archive_document(state: State<AppState>, input: ArchiveInput) -> Result<ArchiveResult, String> {
    let mut database = state.database.lock().map_err(command_error)?;
    let document = database.get_document(input.id).map_err(command_error)?.ok_or("找不到要归档的文件。")?;
    if document.status == "duplicate" { return Err("这是重复文件，请先选择移除副本或仍然保留。".into()); }
    let file_name = safe_file_name(&input.suggested_name)?;
    let relative = safe_relative_folder(&input.suggested_folder)?;
    let settings = database.get_settings().map_err(command_error)?;
    let archive_root = shellexpand_path(&settings.archive_root);
    let folder = archive_root.join(relative);
    fs::create_dir_all(&folder).map_err(command_error)?;
    let destination = unique_destination(&folder, &file_name)?;
    let source = PathBuf::from(&document.path);
    move_file_safely(&source, &destination)?;
    let destination_text = destination.to_string_lossy().to_string();
    let stable_tags = suggestions::stable_tags(&document.name, &document.extracted_text, &document.tags);
    let signature = preference_signature(&document.kind, &stable_tags);
    let (saved, activity) = match database.finalize_archive(
        input.id,
        &signature,
        &file_name,
        &input.suggested_folder,
        &input.tags,
        &document.path,
        &destination_text,
    ) {
        Ok(result) => result,
        Err(error) => {
            let rollback = move_file_safely(&destination, &source);
            return Err(match rollback {
                Ok(()) => format!("无法写入归档记录，文件已回滚：{}", error),
                Err(rollback_error) => format!("无法写入归档记录，且文件回滚失败：{}；{}", error, rollback_error),
            });
        }
    };
    Ok(ArchiveResult { document: saved, activity })
}

fn shellexpand_path(value: &str) -> PathBuf {
    if value == "~" { return dirs::home_dir().unwrap_or_else(|| PathBuf::from(value)); }
    if let Some(rest) = value.strip_prefix("~/") {
        return dirs::home_dir().unwrap_or_default().join(rest);
    }
    PathBuf::from(value)
}

#[tauri::command]
fn undo_activity(state: State<AppState>, activity_id: i64) -> Result<DocumentRecord, String> {
    let mut database = state.database.lock().map_err(command_error)?;
    let activity = database.get_activity(activity_id).map_err(command_error)?.ok_or("找不到操作记录。")?;
    if activity.undone || activity.action != "archived" { return Err("这个操作无法撤销。".into()); }
    let from_path = activity.from_path.clone().ok_or("缺少原始路径。")?;
    let to_path = activity.to_path.clone().ok_or("缺少归档路径。")?;
    if Path::new(&from_path).exists() { return Err("原始位置已经存在同名文件，无法安全撤销。".into()); }
    if !Path::new(&to_path).exists() { return Err("归档文件已经被移动或删除。".into()); }
    if let Some(parent) = Path::new(&from_path).parent() { fs::create_dir_all(parent).map_err(command_error)?; }
    move_file_safely(Path::new(&to_path), Path::new(&from_path))?;
    match database.finalize_undo(&activity, &from_path) {
        Ok(document) => Ok(document),
        Err(error) => {
            let rollback = move_file_safely(Path::new(&from_path), Path::new(&to_path));
            Err(match rollback {
                Ok(()) => format!("无法写入撤销记录，文件已恢复到归档位置：{}", error),
                Err(rollback_error) => format!("无法写入撤销记录，且文件回滚失败：{}；{}", error, rollback_error),
            })
        }
    }
}

#[tauri::command]
fn keep_duplicate(state: State<AppState>, id: i64) -> Result<DocumentRecord, String> {
    state.database.lock().map_err(command_error)?.keep_duplicate(id).map_err(command_error)
}

#[tauri::command]
fn remove_duplicate(app: AppHandle, state: State<AppState>, id: i64) -> Result<(), String> {
    let mut database = state.database.lock().map_err(command_error)?;
    let document = database.get_document(id).map_err(command_error)?.ok_or("找不到重复文件。")?;
    if document.status != "duplicate" { return Err("只有确认的重复文件可以移出队列。".into()); }
    let path = PathBuf::from(&document.path);
    #[cfg(target_os = "macos")]
    {
        let output = Command::new(extractor_path(&app)?)
            .arg("--trash")
            .arg(&path)
            .output()
            .map_err(command_error)?;
        if !output.status.success() {
            let detail = String::from_utf8_lossy(&output.stderr);
            return Err(if detail.trim().is_empty() {
                "无法将重复副本移到废纸篓。".into()
            } else {
                format!("无法将重复副本移到废纸篓：{}", detail.trim())
            });
        }
    }
    #[cfg(not(target_os = "macos"))]
    { return Err("当前平台尚未实现安全移入废纸篓。".into()); }
    database.delete_document(id).map_err(command_error)?;
    Ok(())
}

#[tauri::command]
fn search_documents(state: State<AppState>, query: String) -> Result<Vec<SearchHit>, String> {
    state.database.lock().map_err(command_error)?.search_documents(&query).map_err(command_error)
}

#[tauri::command]
fn get_preview(state: State<AppState>, id: i64) -> Result<PreviewPayload, String> {
    let document = state.database.lock().map_err(command_error)?.get_document(id).map_err(command_error)?.ok_or("找不到预览。")?;
    if document.kind == "image" {
        let bytes = fs::read(&document.path).map_err(command_error)?;
        let encoded = STANDARD.encode(bytes);
        return Ok(PreviewPayload { kind: "image".into(), data_url: Some(format!("data:{};base64,{}", document.mime_type, encoded)), text: None, message: None });
    }
    Ok(PreviewPayload { kind: "text".into(), data_url: None, text: Some(document.extracted_text), message: None })
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data = app.path().app_data_dir()?;
            fs::create_dir_all(&app_data)?;
            let database = Database::open(app_data.join("inbox.sqlite3"))?;
            app.manage(AppState {
                database: Mutex::new(database),
                dropped_paths: Mutex::new(Vec::new()),
                watched_import_count: Mutex::new(0),
            });
            start_downloads_watcher(app.handle().clone());
            if let Some(window) = app.get_webview_window("main") {
                let handle = app.handle().clone();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                        if let Ok(mut queue) = handle.state::<AppState>().dropped_paths.lock() {
                            queue.extend(paths.iter().map(|path| path.to_string_lossy().to_string()));
                        }
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_documents,
            list_activities,
            get_settings,
            save_settings,
            choose_files,
            choose_archive_folder,
            choose_inbox_folder,
            scan_downloads,
            take_dropped_paths,
            take_watched_import_count,
            import_files,
            archive_document,
            undo_activity,
            keep_duplicate,
            remove_duplicate,
            search_documents,
            get_preview,
        ])
        .run(tauri::generate_context!())
        .expect("error while running local file inbox");
}

fn folder_snapshot(folder: &Path) -> DownloadSnapshot {
    let Ok(entries) = fs::read_dir(folder) else { return DownloadSnapshot::new(); };
    entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| path.is_file())
        .filter_map(|path| {
            let metadata = fs::metadata(&path).ok()?;
            Some((path.to_str()?.to_string(), (metadata.len(), metadata.modified().ok())))
        })
        .collect()
}

fn start_downloads_watcher(app: AppHandle) {
    thread::spawn(move || {
        let initial_settings = app
            .state::<AppState>()
            .database
            .lock()
            .ok()
            .and_then(|mut database| database.get_settings().ok());
        let mut watched_folder = initial_settings
            .as_ref()
            .map(|settings| shellexpand_path(&settings.inbox_folder))
            .unwrap_or_default();
        let initial = folder_snapshot(&watched_folder);
        let mut watcher = DownloadsWatcher::new(&initial);
        loop {
            thread::sleep(Duration::from_secs(3));
            let settings = app.state::<AppState>()
                .database
                .lock()
                .ok()
                .and_then(|mut database| database.get_settings().ok());
            let enabled = settings.as_ref().map(|value| value.watch_downloads).unwrap_or(false);
            let current_folder = settings
                .as_ref()
                .map(|value| shellexpand_path(&value.inbox_folder))
                .unwrap_or_default();
            if current_folder != watched_folder {
                watched_folder = current_folder;
                watcher = DownloadsWatcher::new(&folder_snapshot(&watched_folder));
            }
            let current = folder_snapshot(&watched_folder);
            for raw_path in watcher.update(enabled, &current) {
                if let Ok(mut database) = app.state::<AppState>().database.lock() {
                    if let Ok(items) = import_paths(&app, &mut database, vec![raw_path.clone()], false) {
                        watcher.mark_handled(&raw_path);
                        if !items.is_empty() {
                            if let Ok(mut count) = app.state::<AppState>().watched_import_count.lock() {
                                *count += 1;
                            }
                        }
                    }
                }
            }
        }
    });
}
