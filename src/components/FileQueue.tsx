import type { DocumentRecord } from "../types";
import { formatBytes } from "../lib/suggestions";
import { Copy, Plus, Warning } from "./Icons";
import { FileTypeIcon } from "./FileTypeIcon";

interface FileQueueProps {
  documents: DocumentRecord[];
  selectedId?: number;
  loading?: boolean;
  onSelect: (id: number) => void;
  onImport: () => void;
}

function relativeTime(value: string) {
  const seconds = Math.max(1, Math.round((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "刚刚";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric" }).format(new Date(value));
}

export function FileQueue({
  documents,
  selectedId,
  loading = false,
  onSelect,
  onImport,
}: FileQueueProps) {
  return (
    <section className="queue-panel" aria-labelledby="queue-title">
      <header className="queue-header">
        <div>
          <h1 id="queue-title">待处理</h1>
          <p>{documents.length ? `${documents.length} 个文件等待确认` : "收件箱已经清空"}</p>
        </div>
        <button type="button" className="icon-button" onClick={onImport} aria-label="添加文件" title="添加文件">
          <Plus size={19} weight="bold" />
        </button>
      </header>

      <div className="queue-scroll" role="listbox" aria-label="待处理文件">
        {loading ? <QueueSkeleton /> : null}
        {!loading && documents.length === 0 ? (
          <div className="queue-empty">
            <span className="empty-check">✓</span>
            <strong>今天的文件都处理好了</strong>
            <p>拖入新文件后，它们会出现在这里。</p>
            <button type="button" className="button secondary compact" onClick={onImport}>
              添加文件
            </button>
          </div>
        ) : null}
        {!loading
          ? documents.map((document) => {
              const selected = selectedId === document.id;
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  key={document.id}
                  className="file-row"
                  onClick={() => onSelect(document.id)}
                >
                  <span className={`file-icon kind-${document.kind}`}>
                    <FileTypeIcon kind={document.kind} />
                  </span>
                  <span className="file-row-copy">
                    <span className="file-row-name">{document.name}</span>
                    <span className="file-row-meta">
                      {formatBytes(document.size)}
                      <span aria-hidden="true">•</span>
                      {relativeTime(document.importedAt)}
                    </span>
                  </span>
                  {document.status === "duplicate" ? (
                    <span className="row-status duplicate" title="发现重复文件">
                      <Copy size={15} weight="bold" aria-hidden="true" />
                      <span className="sr-only">重复文件</span>
                    </span>
                  ) : document.status === "error" ? (
                    <span className="row-status error" title="处理失败">
                      <Warning size={15} weight="fill" aria-hidden="true" />
                      <span className="sr-only">处理失败</span>
                    </span>
                  ) : null}
                </button>
              );
            })
          : null}
      </div>

      <footer className="queue-footer">
        <span><kbd>J</kbd><kbd>K</kbd> 切换</span>
        <span><kbd>Enter</kbd> 归档</span>
      </footer>
    </section>
  );
}

function QueueSkeleton() {
  return (
    <div className="queue-skeleton" aria-label="正在读取文件" aria-live="polite">
      {[0, 1, 2].map((item) => (
        <div className="skeleton-row" key={item}>
          <span className="skeleton square" />
          <span className="skeleton-lines">
            <span className="skeleton line wide" />
            <span className="skeleton line short" />
          </span>
        </div>
      ))}
    </div>
  );
}
