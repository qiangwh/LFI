import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { backend } from "./lib/backend";
import type {
  ActivityRecord,
  AppSettings,
  AppView,
  ArchiveInput,
  DocumentRecord,
  DownloadsScanResult,
  PreviewPayload,
  SearchHit,
} from "./types";
import { Sidebar } from "./components/Sidebar";
import { FileQueue } from "./components/FileQueue";
import { DocumentPreview } from "./components/DocumentPreview";
import { SuggestionInspector } from "./components/SuggestionInspector";
import { SearchOverlay } from "./components/SearchOverlay";
import { ArchiveLibrary } from "./components/ArchiveLibrary";
import { ActivityView } from "./components/ActivityView";
import { SettingsView } from "./components/SettingsView";
import { DownloadsImportDialog } from "./components/DownloadsImportDialog";
import { DropOverlay } from "./components/DropOverlay";
import { Toast, type ToastState } from "./components/Toast";
import { MagnifyingGlass, Moon, Plus, Sun } from "./components/Icons";

type Theme = "light" | "dark" | "system";

function initialTheme(): Theme {
  try {
    return (localStorage.getItem("file-inbox.theme") as Theme) || "system";
  } catch {
    return "system";
  }
}

function isTextInput(target: EventTarget | null) {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

export default function App() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [view, setView] = useState<AppView>("inbox");
  const [selectedId, setSelectedId] = useState<number>();
  const [preview, setPreview] = useState<PreviewPayload>();
  const [loading, setLoading] = useState(true);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [downloadsImportOpen, setDownloadsImportOpen] = useState(false);
  const [downloadsScan, setDownloadsScan] = useState<DownloadsScanResult>();
  const [downloadsScanLoading, setDownloadsScanLoading] = useState(false);
  const [downloadsImporting, setDownloadsImporting] = useState(false);
  const [downloadsScanError, setDownloadsScanError] = useState<string>();
  const [toast, setToast] = useState<ToastState>();
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const toastTimer = useRef<number | undefined>(undefined);

  const pendingDocuments = useMemo(
    () => documents.filter((item) => item.status === "pending" || item.status === "duplicate" || item.status === "error"),
    [documents],
  );
  const archivedDocuments = useMemo(
    () => documents.filter((item) => item.status === "archived"),
    [documents],
  );
  const selectedDocument = useMemo(
    () => documents.find((item) => item.id === selectedId),
    [documents, selectedId],
  );

  const showToast = useCallback((next: ToastState, duration = 5600) => {
    window.clearTimeout(toastTimer.current);
    setToast(next);
    toastTimer.current = window.setTimeout(() => setToast(undefined), duration);
  }, []);

  const refresh = useCallback(async (preserveSelection = true) => {
    const [nextDocuments, nextActivities, nextSettings] = await Promise.all([
      backend.listDocuments(),
      backend.listActivities(),
      backend.getSettings(),
    ]);
    setDocuments(nextDocuments);
    setActivities(nextActivities);
    setSettings(nextSettings);
    const nextPending = nextDocuments.filter((item) => item.status !== "archived");
    setSelectedId((current) => {
      if (preserveSelection && current && nextPending.some((item) => item.id === current)) return current;
      return nextPending[0]?.id;
    });
  }, []);

  useEffect(() => {
    refresh(false)
      .catch((error) => showToast({ message: "无法打开本地数据库", detail: String(error), kind: "error" }))
      .finally(() => setLoading(false));
  }, [refresh, showToast]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedId) {
      setPreview(undefined);
      return;
    }
    setPreviewLoading(true);
    backend
      .getPreview(selectedId)
      .then((next) => {
        if (!cancelled) setPreview(next);
      })
      .catch((error) => {
        if (!cancelled) setPreview({ kind: "unavailable", message: String(error) });
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    try {
      localStorage.setItem("file-inbox.theme", theme);
    } catch {
      // Some sandboxed previews disable persistent storage.
    }
  }, [theme]);

  const importPaths = useCallback(async (paths: string[]) => {
    if (!paths.length) return;
    setLoading(true);
    try {
      const imported = await backend.importPaths(paths);
      await refresh(false);
      setView("inbox");
      setSelectedId(imported[0]?.id);
      showToast({ message: `已加入 ${imported.length} 个文件`, detail: "内容已在本机完成提取和分类", kind: "success" });
    } catch (error) {
      showToast({ message: "导入失败", detail: error instanceof Error ? error.message : String(error), kind: "error" });
    } finally {
      setLoading(false);
      setDragActive(false);
    }
  }, [refresh, showToast]);

  const importBrowserFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    setLoading(true);
    try {
      const imported = await backend.importBrowserFiles(files);
      await refresh(false);
      setView("inbox");
      setSelectedId(imported[0]?.id);
      showToast({
        message: `已加入 ${imported.length} 个文件`,
        detail: backend.isDesktop() ? "已在本机读取内容" : "浏览器预览只读取纯文本；桌面版提供 PDF 和图片 OCR",
        kind: "success",
      });
    } catch (error) {
      showToast({ message: "导入失败", detail: error instanceof Error ? error.message : String(error), kind: "error" });
    } finally {
      setLoading(false);
      setDragActive(false);
    }
  }, [refresh, showToast]);

  const chooseFiles = useCallback(async () => {
    if (backend.isDesktop()) {
      try {
        const paths = await backend.chooseFiles();
        await importPaths(paths);
      } catch (error) {
        showToast({ message: "无法打开文件选择器", detail: String(error), kind: "error" });
      }
      return;
    }
    document.getElementById("browser-file-input")?.click();
  }, [importPaths, showToast]);

  const scanDownloads = useCallback(async () => {
    setDownloadsImportOpen(true);
    setDownloadsScan(undefined);
    setDownloadsScanError(undefined);
    setDownloadsScanLoading(true);
    try {
      setDownloadsScan(await backend.scanDownloads());
    } catch (error) {
      setDownloadsScanError(error instanceof Error ? error.message : String(error));
    } finally {
      setDownloadsScanLoading(false);
    }
  }, []);

  const chooseInboxFolder = useCallback(async () => {
    try {
      const folder = await backend.chooseInboxFolder();
      if (!folder) return undefined;
      setSettings((current) => (current ? { ...current, inboxFolder: folder } : current));
      return folder;
    } catch (error) {
      showToast({ message: "无法选择扫描文件夹", detail: error instanceof Error ? error.message : String(error), kind: "error" });
      return undefined;
    }
  }, [showToast]);

  const chooseInboxFolderAndScan = useCallback(async () => {
    const folder = await chooseInboxFolder();
    if (folder) await scanDownloads();
  }, [chooseInboxFolder, scanDownloads]);

  const chooseArchiveFolder = useCallback(async () => {
    try {
      return await backend.chooseArchiveFolder();
    } catch (error) {
      showToast({ message: "无法选择归档目录", detail: error instanceof Error ? error.message : String(error), kind: "error" });
      return undefined;
    }
  }, [showToast]);

  const closeDownloadsImport = useCallback(() => {
    if (downloadsImporting) return;
    setDownloadsImportOpen(false);
  }, [downloadsImporting]);

  const importExistingDownloads = useCallback(async (paths: string[]) => {
    if (!paths.length) return;
    setDownloadsImporting(true);
    try {
      const imported = await backend.importPaths(paths);
      await refresh(false);
      setDownloadsImportOpen(false);
      setView("inbox");
      setSelectedId(imported[0]?.id);
      showToast({
        message: imported.length ? `已加入 ${imported.length} 个历史文件` : "没有新增文件",
        detail: imported.length ? "已进入待确认队列；原文件尚未移动" : "所选文件可能已经在收件箱中",
        kind: imported.length ? "success" : "info",
      });
    } catch (error) {
      showToast({ message: "批量导入失败", detail: error instanceof Error ? error.message : String(error), kind: "error" });
    } finally {
      setDownloadsImporting(false);
    }
  }, [refresh, showToast]);

  useEffect(() => {
    if (!backend.isDesktop()) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      backend.takeDroppedPaths().then((paths) => {
        if (!cancelled && paths.length) void importPaths(paths);
      }).catch(() => undefined);
    }, 350);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [importPaths]);

  useEffect(() => {
    if (!backend.isDesktop()) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      backend.takeWatchedImportCount().then(async (count) => {
        if (cancelled || count < 1) return;
        await refresh(false);
        setView("inbox");
        showToast({
          message: `Downloads 新增 ${count} 个文件`,
          detail: "已加入待确认队列；原文件尚未移动",
          kind: "info",
        });
      }).catch(() => undefined);
    }, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [refresh, showToast]);

  const archiveSelected = useCallback(async (input: ArchiveInput) => {
    setBusy(true);
    try {
      const result = await backend.archiveDocument(input);
      await refresh(false);
      showToast({
        message: `已归档 ${result.document.suggestedName}`,
        detail: result.document.suggestedFolder,
        kind: "success",
        actionLabel: "撤销",
        onAction: async () => {
          await backend.undoActivity(result.activity.id);
          await refresh(false);
          showToast({ message: "已撤销归档", detail: "文件已回到收件箱", kind: "info" });
        },
      });
    } catch (error) {
      showToast({ message: "归档失败", detail: error instanceof Error ? error.message : String(error), kind: "error" });
    } finally {
      setBusy(false);
    }
  }, [refresh, showToast]);

  const undoActivity = useCallback(async (activityId: number) => {
    try {
      await backend.undoActivity(activityId);
      await refresh(false);
      showToast({ message: "操作已撤销", detail: "文件已回到收件箱", kind: "info" });
    } catch (error) {
      showToast({ message: "无法撤销", detail: error instanceof Error ? error.message : String(error), kind: "error" });
    }
  }, [refresh, showToast]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && !isTextInput(event.target)) {
        const latest = activities.find((item) => item.action === "archived" && !item.undone);
        if (latest) {
          event.preventDefault();
          void undoActivity(latest.id);
        }
        return;
      }
      if (view !== "inbox" || searchOpen || isTextInput(event.target)) return;
      const index = pendingDocuments.findIndex((item) => item.id === selectedId);
      if (event.key.toLowerCase() === "j" || event.key === "ArrowDown") {
        event.preventDefault();
        const next = pendingDocuments[Math.min(pendingDocuments.length - 1, Math.max(0, index + 1))];
        if (next) setSelectedId(next.id);
      }
      if (event.key.toLowerCase() === "k" || event.key === "ArrowUp") {
        event.preventDefault();
        const previous = pendingDocuments[Math.max(0, index <= 0 ? 0 : index - 1)];
        if (previous) setSelectedId(previous.id);
      }
      if (event.key.toLowerCase() === "e") {
        event.preventDefault();
        document.getElementById("suggested-name")?.focus();
      }
      if (event.key === "Enter" && selectedDocument && selectedDocument.status === "pending") {
        event.preventDefault();
        void archiveSelected({
          id: selectedDocument.id,
          suggestedName: selectedDocument.suggestedName,
          suggestedFolder: selectedDocument.suggestedFolder,
          tags: selectedDocument.tags,
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activities, archiveSelected, pendingDocuments, searchOpen, selectedDocument, selectedId, undoActivity, view]);

  const cycleTheme = () => {
    setTheme((current) => (current === "system" ? "light" : current === "light" ? "dark" : "system"));
  };

  const onSearchSelect = (result: SearchHit) => {
    setSearchOpen(false);
    if (result.status === "archived") {
      setView("library");
    } else {
      setView("inbox");
      setSelectedId(result.id);
    }
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    if (!backend.isDesktop()) void importBrowserFiles(event.dataTransfer.files);
    setDragActive(false);
  };

  return (
    <div
      className="app-shell"
      onDragEnter={(event) => {
        event.preventDefault();
        if (event.dataTransfer.types.includes("Files")) setDragActive(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragActive(false);
      }}
      onDrop={handleDrop}
    >
      <a className="skip-link" href="#main-content">跳到主要内容</a>
      <input
        id="browser-file-input"
        className="visually-hidden-file"
        type="file"
        multiple
        onChange={(event) => {
          if (event.target.files) void importBrowserFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <Sidebar view={view} pendingCount={pendingDocuments.length} onViewChange={setView} />

      <section className="workspace">
        <header className="app-toolbar" data-tauri-drag-region>
          <button type="button" className="search-trigger" onClick={() => setSearchOpen(true)}>
            <MagnifyingGlass size={17} weight="bold" aria-hidden="true" />
            <span>搜索文件内容</span>
            <kbd>⌘ K</kbd>
          </button>
          <div className="toolbar-actions">
            <button
              type="button"
              className="icon-button"
              onClick={cycleTheme}
              aria-label={`主题：${theme === "system" ? "跟随系统" : theme === "light" ? "浅色" : "深色"}`}
              title="切换主题"
            >
              {theme === "dark" ? <Moon size={18} weight="fill" /> : <Sun size={18} weight={theme === "light" ? "fill" : "regular"} />}
            </button>
            <button type="button" className="button secondary compact" onClick={chooseFiles}>
              <Plus size={17} weight="bold" /> 添加文件
            </button>
          </div>
        </header>

        {view === "inbox" ? (
          <div className="inbox-layout">
            <FileQueue
              documents={pendingDocuments}
              selectedId={selectedId}
              loading={loading}
              onSelect={setSelectedId}
              onImport={chooseFiles}
            />
            <DocumentPreview document={selectedDocument} preview={preview} loading={previewLoading} />
            <SuggestionInspector
              document={selectedDocument}
              busy={busy}
              onArchive={archiveSelected}
              onKeepDuplicate={async (id) => {
                await backend.keepDuplicate(id);
                await refresh();
              }}
              onRemoveDuplicate={async (id) => {
                await backend.removeDuplicate(id);
                await refresh(false);
                showToast({ message: "重复副本已移出队列", detail: "已有归档文件未受影响", kind: "info" });
              }}
            />
          </div>
        ) : null}

        {view === "library" ? <ArchiveLibrary documents={archivedDocuments} onSearch={() => setSearchOpen(true)} /> : null}
        {view === "activity" ? <ActivityView activities={activities} onUndo={undoActivity} /> : null}
        {view === "settings" && settings ? (
          <SettingsView
            settings={settings}
            desktop={backend.isDesktop()}
            onImportDownloads={scanDownloads}
            onChooseArchiveFolder={chooseArchiveFolder}
            onChooseInboxFolder={chooseInboxFolder}
            onSave={async (next) => {
              const saved = await backend.saveSettings(next);
              setSettings(saved);
              showToast({ message: "设置已保存", kind: "success" });
            }}
            onResetDemo={() => {
              backend.resetDemo();
              void refresh(false);
              showToast({ message: "演示数据已重置", kind: "info" });
            }}
          />
        ) : null}
      </section>

      <SearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSearch={backend.searchDocuments}
        onSelect={onSearchSelect}
      />
      <DownloadsImportDialog
        open={downloadsImportOpen}
        scan={downloadsScan}
        loading={downloadsScanLoading}
        importing={downloadsImporting}
        error={downloadsScanError}
        onClose={closeDownloadsImport}
        onRetry={scanDownloads}
        onChooseFolder={chooseInboxFolderAndScan}
        onImport={importExistingDownloads}
      />
      {dragActive ? <DropOverlay /> : null}
      {toast ? <Toast {...toast} onClose={() => setToast(undefined)} /> : null}
    </div>
  );
}
