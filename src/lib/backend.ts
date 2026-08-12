import { applyFolderPreference, createLocalSuggestion, preferenceSignatureForContent } from "./suggestions.js";
import { demoActivities, demoDocuments, demoSettings } from "../data/demo.js";
import type {
  ActivityRecord,
  AppSettings,
  ArchiveInput,
  ArchiveResult,
  DocumentRecord,
  DownloadsScanResult,
  FolderPreference,
  PreviewPayload,
  SearchHit,
} from "../types.js";

interface TauriInternals {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
  }
}

const STORAGE_KEY = "local-file-inbox.demo.v1";

interface DemoState {
  documents: DocumentRecord[];
  activities: ActivityRecord[];
  settings: AppSettings;
  nextId: number;
  nextActivityId: number;
  folderPreferences: FolderPreference[];
}

let memoryDemoState: DemoState | undefined;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function initialDemoState(): DemoState {
  return {
    documents: clone(demoDocuments),
    activities: clone(demoActivities),
    settings: clone(demoSettings),
    nextId: 100,
    nextActivityId: 100,
    folderPreferences: [],
  };
}

function readDemoState(): DemoState {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value) {
      const state = JSON.parse(value) as DemoState;
      state.folderPreferences ||= [];
      state.settings.inboxFolder ||= "~/Downloads";
      return state;
    }
  } catch {
    // Sandboxed previews can disable localStorage. The interactive demo still
    // behaves normally by keeping its state in memory for the current tab.
  }
  if (!memoryDemoState) memoryDemoState = initialDemoState();
  return clone(memoryDemoState);
}

function writeDemoState(state: DemoState) {
  memoryDemoState = clone(state);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // The in-memory fallback above is enough for this preview session.
  }
}

function isTauri() {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__?.invoke);
}

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const tauri = window.__TAURI_INTERNALS__;
  if (!tauri) throw new Error("Tauri runtime is unavailable");
  return tauri.invoke<T>(command, args);
}

function toDataUrl(file: File): Promise<string | undefined> {
  if (!file.type.startsWith("image/")) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : undefined);
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}

async function readBrowserText(file: File) {
  const textExtensions = [".txt", ".md", ".json", ".csv", ".log", ".ts", ".tsx", ".js", ".py"];
  const extension = `.${file.name.split(".").pop()?.toLowerCase() || ""}`;
  if (!file.type.startsWith("text/") && !textExtensions.includes(extension)) return "";
  return file.text();
}

export const backend = {
  isDesktop: isTauri,

  async listDocuments(status?: string): Promise<DocumentRecord[]> {
    if (isTauri()) return invoke("list_documents", { status: status || null });
    const state = readDemoState();
    return clone(status ? state.documents.filter((item) => item.status === status) : state.documents);
  },

  async getSettings(): Promise<AppSettings> {
    if (isTauri()) return invoke("get_settings");
    return clone(readDemoState().settings);
  },

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    if (isTauri()) return invoke("save_settings", { settings });
    const state = readDemoState();
    state.settings = clone(settings);
    writeDemoState(state);
    return clone(settings);
  },

  async listActivities(): Promise<ActivityRecord[]> {
    if (isTauri()) return invoke("list_activities");
    return clone(readDemoState().activities).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async importPaths(paths: string[]): Promise<DocumentRecord[]> {
    if (!isTauri()) throw new Error("浏览器预览无法读取系统路径，请直接拖入文件。");
    return invoke("import_files", { paths });
  },

  async chooseFiles(): Promise<string[]> {
    if (!isTauri()) return [];
    return invoke("choose_files");
  },

  async chooseArchiveFolder(): Promise<string | undefined> {
    if (!isTauri()) return undefined;
    return (await invoke<string | null>("choose_archive_folder")) || undefined;
  },

  async chooseInboxFolder(): Promise<string | undefined> {
    if (!isTauri()) return undefined;
    return (await invoke<string | null>("choose_inbox_folder")) || undefined;
  },

  async scanDownloads(): Promise<DownloadsScanResult> {
    if (!isTauri()) throw new Error("导入现有文件夹仅在桌面版可用。");
    return invoke("scan_downloads");
  },

  async takeDroppedPaths(): Promise<string[]> {
    if (!isTauri()) return [];
    return invoke("take_dropped_paths");
  },

  async takeWatchedImportCount(): Promise<number> {
    if (!isTauri()) return 0;
    return invoke("take_watched_import_count");
  },

  async importBrowserFiles(files: File[]): Promise<DocumentRecord[]> {
    if (isTauri()) throw new Error("桌面版请使用文件路径导入。");
    const state = readDemoState();
    const imported: DocumentRecord[] = [];

    for (const file of files) {
      const text = await readBrowserText(file);
      const baseSuggestion = createLocalSuggestion({
          name: file.name,
          text,
          modifiedAt: new Date(file.lastModified || Date.now()).toISOString(),
        });
      const suggested = applyFolderPreference(
        baseSuggestion,
        state.folderPreferences,
        preferenceSignatureForContent(file.name, text, baseSuggestion.kind, baseSuggestion.tags),
      );
      const thumbnailDataUrl = await toDataUrl(file);
      const extension = file.name.includes(".") ? `.${file.name.split(".").pop()?.toLowerCase()}` : "";
      const record: DocumentRecord = {
        id: state.nextId++,
        name: file.name,
        path: file.name,
        extension,
        kind: suggested.kind,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        importedAt: new Date().toISOString(),
        modifiedAt: new Date(file.lastModified || Date.now()).toISOString(),
        status: "pending",
        extractedText: text || "浏览器演示模式不会对 PDF 和图片执行 OCR。安装桌面版后，将使用本机 Apple Vision 和 PDFKit 提取内容。",
        excerpt: text.slice(0, 150) || "已导入文件。桌面版会在本机提取其中的文字。",
        tags: suggested.tags,
        suggestedName: suggested.suggestedName,
        suggestedFolder: suggested.folder,
        suggestionReasons: suggested.reasons,
        confidence: text ? suggested.confidence : 0.46,
        extractionMethod: text ? "浏览器文本读取" : "等待桌面端 OCR",
        thumbnailDataUrl,
      };
      state.documents.unshift(record);
      state.activities.unshift({
        id: state.nextActivityId++,
        documentId: record.id,
        action: "imported",
        title: `已导入 ${record.name}`,
        detail: "文件已加入待处理队列",
        createdAt: new Date().toISOString(),
        undone: false,
      });
      imported.push(record);
    }

    writeDemoState(state);
    return clone(imported);
  },

  async archiveDocument(input: ArchiveInput): Promise<ArchiveResult> {
    if (isTauri()) return invoke("archive_document", { input });
    const state = readDemoState();
    const index = state.documents.findIndex((item) => item.id === input.id);
    if (index < 0) throw new Error("找不到要归档的文件。");
    const current = state.documents[index];
    const learningSignature = preferenceSignatureForContent(current.name, current.extractedText, current.kind, current.tags);
    if (current.status === "duplicate") throw new Error("这是重复文件，请先确认是否仍要保留副本。");
    const archived: DocumentRecord = {
      ...current,
      status: "archived",
      suggestedName: input.suggestedName,
      suggestedFolder: input.suggestedFolder,
      tags: input.tags,
      path: `${state.settings.archiveRoot}/${input.suggestedFolder}/${input.suggestedName}`,
    };
    const activity: ActivityRecord = {
      id: state.nextActivityId++,
      documentId: current.id,
      action: "archived",
      title: `已归档 ${input.suggestedName}`,
      detail: `重命名并移动到 ${input.suggestedFolder}`,
      fromPath: current.path,
      toPath: archived.path,
      createdAt: new Date().toISOString(),
      undone: false,
    };
    state.documents[index] = archived;
    state.activities.unshift(activity);
    const previous = state.folderPreferences.find((item) => item.signature === learningSignature && item.folder === input.suggestedFolder);
    if (previous) {
      previous.useCount += 1;
      previous.updatedAt = new Date().toISOString();
    } else {
      const learnedAt = new Date(Date.now() + state.nextActivityId).toISOString();
      state.folderPreferences.push({
        signature: learningSignature,
        folder: input.suggestedFolder,
        useCount: 1,
        updatedAt: learnedAt,
      });
    }
    writeDemoState(state);
    return clone({ document: archived, activity });
  },

  async keepDuplicate(id: number): Promise<DocumentRecord> {
    if (isTauri()) return invoke("keep_duplicate", { id });
    const state = readDemoState();
    const record = state.documents.find((item) => item.id === id);
    if (!record) throw new Error("找不到重复文件。");
    record.status = "pending";
    record.duplicateOf = undefined;
    record.suggestionReasons = record.suggestionReasons.filter((reason: string) => !reason.includes("完全相同"));
    writeDemoState(state);
    return clone(record);
  },

  async removeDuplicate(id: number): Promise<void> {
    if (isTauri()) return invoke("remove_duplicate", { id });
    const state = readDemoState();
    state.documents = state.documents.filter((item) => item.id !== id);
    writeDemoState(state);
  },

  async undoActivity(activityId: number): Promise<DocumentRecord> {
    if (isTauri()) return invoke("undo_activity", { activityId });
    const state = readDemoState();
    const activity = state.activities.find((item) => item.id === activityId);
    if (!activity || activity.undone || !activity.fromPath) throw new Error("这个操作无法撤销。");
    const document = state.documents.find((item) => item.id === activity.documentId);
    if (!document) throw new Error("找不到对应文件。");
    document.path = activity.fromPath;
    document.status = "pending";
    activity.undone = true;
    state.activities.unshift({
      id: state.nextActivityId++,
      documentId: document.id,
      action: "undone",
      title: `已撤销 ${activity.title.replace("已归档 ", "")}`,
      detail: "文件已回到收件箱",
      createdAt: new Date().toISOString(),
      undone: false,
    });
    writeDemoState(state);
    return clone(document);
  },

  async searchDocuments(query: string): Promise<SearchHit[]> {
    if (isTauri()) return invoke("search_documents", { query });
    const normalized = query.trim().toLowerCase();
    if (!normalized) return [];
    return clone(
      readDemoState().documents
        .filter((item) =>
          [item.name, item.suggestedName, item.extractedText, item.tags.join(" "), item.suggestedFolder]
            .join("\n")
            .toLowerCase()
            .includes(normalized),
        )
        .map((item) => ({ ...item, matchExcerpt: item.excerpt })),
    );
  },

  async getPreview(id: number): Promise<PreviewPayload> {
    if (isTauri()) return invoke("get_preview", { id });
    const item = readDemoState().documents.find((document) => document.id === id);
    if (!item) return { kind: "unavailable", message: "找不到预览。" };
    if (item.thumbnailDataUrl) return { kind: "image", dataUrl: item.thumbnailDataUrl };
    return { kind: "text", text: item.extractedText };
  },

  resetDemo() {
    memoryDemoState = undefined;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // No persistent storage is available in this preview context.
    }
  },
};
