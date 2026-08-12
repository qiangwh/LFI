import { useEffect, useMemo, useRef, useState } from "react";
import type { DownloadCandidate, DownloadsScanResult } from "../types";
import { formatBytes } from "../lib/suggestions";
import { FileTypeIcon } from "./FileTypeIcon";
import { Check, Files, Folder, ShieldCheck, Warning, X } from "./Icons";

interface DownloadsImportDialogProps {
  open: boolean;
  scan?: DownloadsScanResult;
  loading: boolean;
  importing: boolean;
  error?: string;
  onClose: () => void;
  onRetry: () => void;
  onChooseFolder: () => Promise<void>;
  onImport: (paths: string[]) => Promise<void>;
}

function shortDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未知时间";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function DownloadsImportDialog({
  open,
  scan,
  loading,
  importing,
  error,
  onClose,
  onRetry,
  onChooseFolder,
  onImport,
}: DownloadsImportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!scan) return;
    setSelected(new Set(scan.files.filter((file) => file.defaultSelected).map((file) => file.path)));
  }, [scan]);

  const selectedFiles = useMemo(
    () => scan?.files.filter((file) => selected.has(file.path)) ?? [],
    [scan, selected],
  );
  const extractable = scan?.files.filter((file) => file.extractionCapability === "content") ?? [];
  const allSelected = Boolean(scan?.files.length) && scan!.files.every((file) => selected.has(file.path));
  const onlyExtractableSelected =
    extractable.length > 0 && selected.size === extractable.length && extractable.every((file) => selected.has(file.path));

  const toggleFile = (file: DownloadCandidate) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(file.path)) next.delete(file.path);
      else next.add(file.path);
      return next;
    });
  };

  return (
    <dialog
      ref={dialogRef}
      className="downloads-dialog"
      onClose={onClose}
      onCancel={(event) => {
        if (importing) {
          event.preventDefault();
          return;
        }
        onClose();
      }}
    >
      <div className="downloads-import-shell">
        <header className="downloads-import-header">
          <span className="downloads-import-mark"><Files size={22} weight="duotone" /></span>
          <div>
            <h2>导入现有文件</h2>
            <p>先预览再加入待确认队列；这一步不会移动、重命名或删除文件。</p>
          </div>
          <button type="button" className="icon-button small" onClick={onClose} disabled={importing} aria-label="关闭导入窗口">
            <X size={17} weight="bold" />
          </button>
        </header>

        {loading ? <DownloadsScanSkeleton /> : null}

        {!loading && error ? (
          <div className="downloads-import-state error-state">
            <Warning size={28} weight="duotone" />
            <strong>无法扫描文件夹</strong>
            <p>{error}</p>
            <div className="downloads-error-actions">
              <button type="button" className="button secondary compact" onClick={() => void onChooseFolder()}>选择文件夹</button>
              <button type="button" className="button ghost compact" onClick={onRetry}>重新扫描</button>
            </div>
          </div>
        ) : null}

        {!loading && !error && scan ? (
          <>
            <div className="downloads-scan-summary">
              <span className="downloads-folder"><Folder size={16} weight="duotone" /> {scan.folder}</span>
              <span>{scan.files.length} 个可导入文件</span>
              {scan.skippedImported ? <span>{scan.skippedImported} 个已在收件箱中</span> : null}
              {scan.skippedIncomplete ? <span>{scan.skippedIncomplete} 个仍在下载</span> : null}
              {scan.skippedHidden ? <span>{scan.skippedHidden} 个隐藏文件</span> : null}
            </div>

            {scan.files.length ? (
              <>
                <div className="downloads-selection-tools">
                  <button
                    type="button"
                    className="button ghost compact"
                    onClick={() => setSelected(new Set(allSelected ? [] : scan.files.map((file) => file.path)))}
                  >
                    {allSelected ? "取消全选" : "全选"}
                  </button>
                  <button
                    type="button"
                    className="button ghost compact"
                    onClick={() => setSelected(new Set(onlyExtractableSelected ? [] : extractable.map((file) => file.path)))}
                  >
                    {onlyExtractableSelected ? "取消内容可提取文件" : "只选内容可提取文件"}
                  </button>
                  <span>压缩包、视频和表格等仅索引元数据，默认未勾选。</span>
                </div>

                <div className="downloads-file-list" aria-label="所选文件夹的文件列表">
                  {scan.files.map((file) => {
                    const checked = selected.has(file.path);
                    return (
                      <label className="downloads-file-row" key={file.path} data-selected={checked || undefined}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleFile(file)}
                          aria-label={`选择 ${file.name}`}
                        />
                        <span className={`file-icon kind-${file.kind}`}><FileTypeIcon kind={file.kind} /></span>
                        <span className="downloads-file-copy">
                          <strong>{file.name}</strong>
                          <span>{file.note}</span>
                        </span>
                        <span className="downloads-file-meta">
                          <span>{formatBytes(file.size)}</span>
                          <time dateTime={file.modifiedAt}>{shortDate(file.modifiedAt)}</time>
                        </span>
                        <span className={`capability-badge ${file.extractionCapability}`}>
                          {file.extractionCapability === "content" ? <Check size={13} weight="bold" /> : <Warning size={13} weight="bold" />}
                          {file.extractionCapability === "content" ? "可提取内容" : "仅文件信息"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="downloads-import-state empty-state">
                <Check size={28} weight="duotone" />
                <strong>没有需要导入的历史文件</strong>
                <p>隐藏文件、未完成下载和已经加入收件箱的路径都已自动排除。</p>
              </div>
            )}
          </>
        ) : null}

        <footer className="downloads-import-footer">
          <span><ShieldCheck size={15} weight="duotone" /> 文件内容只在本机处理</span>
          <div>
            <button type="button" className="button secondary compact" onClick={onClose} disabled={importing}>取消</button>
            <button
              type="button"
              className="button primary compact"
              disabled={!selectedFiles.length || loading || importing}
              onClick={() => void onImport(selectedFiles.map((file) => file.path))}
            >
              {importing ? `正在加入 ${selectedFiles.length} 个文件…` : `加入队列（${selectedFiles.length}）`}
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}

function DownloadsScanSkeleton() {
  return (
    <div className="downloads-scan-skeleton" aria-label="正在扫描所选文件夹">
      <span className="skeleton line medium" />
      {[0, 1, 2, 3].map((item) => (
        <div className="skeleton-result" key={item}>
          <span className="skeleton square" />
          <span className="skeleton-lines">
            <span className="skeleton line wide" />
            <span className="skeleton line medium" />
          </span>
        </div>
      ))}
    </div>
  );
}
