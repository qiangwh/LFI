import { useEffect, useRef, useState } from "react";
import type { SearchHit } from "../types";
import { formatBytes } from "../lib/suggestions";
import { FileTypeIcon } from "./FileTypeIcon";
import { MagnifyingGlass, X } from "./Icons";

interface SearchOverlayProps {
  open: boolean;
  onClose: () => void;
  onSearch: (query: string) => Promise<SearchHit[]>;
  onSelect: (result: SearchHit) => void;
}

export function SearchOverlay({ open, onClose, onSearch, onSelect }: SearchOverlayProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      requestAnimationFrame(() => inputRef.current?.focus());
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults([]);
    }
  }, [open]);

  useEffect(() => {
    let cancelled = false;
    if (!query.trim()) {
      setResults([]);
      return;
    }
    setLoading(true);
    const timeout = window.setTimeout(async () => {
      const next = await onSearch(query);
      if (!cancelled) {
        setResults(next);
        setLoading(false);
      }
    }, 140);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [query, onSearch]);

  return (
    <dialog
      ref={dialogRef}
      className="search-dialog"
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="search-box">
        <div className="search-input-row">
          <MagnifyingGlass size={21} weight="bold" aria-hidden="true" />
          <label className="sr-only" htmlFor="global-search">搜索所有文件</label>
          <input
            ref={inputRef}
            id="global-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索文件名、正文、标签或目录"
            autoComplete="off"
          />
          <button type="button" className="icon-button small" onClick={onClose} aria-label="关闭搜索">
            <X size={17} weight="bold" />
          </button>
        </div>

        <div className="search-results" aria-live="polite">
          {!query ? (
            <div className="search-prompt">
              <strong>可以搜到文件里的文字</strong>
              <p>试试“数据库连接错误”“腾讯云发票”或“青禾合同”。</p>
            </div>
          ) : null}
          {loading ? <SearchSkeleton /> : null}
          {!loading && query && results.length === 0 ? (
            <div className="search-prompt">
              <strong>没有找到相关文件</strong>
              <p>可以换一个关键词，或检查文件是否已经完成文字提取。</p>
            </div>
          ) : null}
          {!loading
            ? results.map((result) => (
                <button
                  type="button"
                  className="search-result"
                  key={result.id}
                  onClick={() => onSelect(result)}
                >
                  <span className={`file-icon kind-${result.kind}`}>
                    <FileTypeIcon kind={result.kind} />
                  </span>
                  <span className="search-result-copy">
                    <strong>{result.suggestedName || result.name}</strong>
                    <span>{result.matchExcerpt || result.excerpt}</span>
                    <small>{result.suggestedFolder} · {formatBytes(result.size)}</small>
                  </span>
                </button>
              ))
            : null}
        </div>
        <footer className="search-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>Enter</kbd> 打开</span>
          <span><kbd>Esc</kbd> 关闭</span>
        </footer>
      </div>
    </dialog>
  );
}

function SearchSkeleton() {
  return (
    <div className="search-skeleton">
      {[0, 1, 2].map((item) => (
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
