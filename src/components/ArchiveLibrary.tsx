import type { DocumentRecord } from "../types";
import { formatBytes } from "../lib/suggestions";
import { FolderOpen, MagnifyingGlass } from "./Icons";
import { FileTypeIcon } from "./FileTypeIcon";

interface ArchiveLibraryProps {
  documents: DocumentRecord[];
  onSearch: () => void;
}

export function ArchiveLibrary({ documents, onSearch }: ArchiveLibraryProps) {
  return (
    <main className="single-view" id="main-content">
      <header className="single-view-header">
        <div>
          <h1>已归档</h1>
          <p>所有文件仍保存在你选择的本地目录中。</p>
        </div>
        <button type="button" className="button secondary" onClick={onSearch}>
          <MagnifyingGlass size={17} weight="bold" /> 搜索内容
        </button>
      </header>

      {documents.length ? (
        <div className="library-list">
          {documents.map((document) => (
            <div className="library-row" key={document.id}>
              <span className={`file-icon kind-${document.kind}`}>
                <FileTypeIcon kind={document.kind} />
              </span>
              <div className="library-copy">
                <strong>{document.suggestedName}</strong>
                <span>{document.excerpt}</span>
              </div>
              <div className="library-location">
                <span><FolderOpen size={15} /> {document.suggestedFolder}</span>
                <small>{formatBytes(document.size)}</small>
              </div>
              <div className="library-tags">
                {document.tags.slice(0, 3).map((tag) => <span key={tag}>{tag}</span>)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="large-empty">
          <FolderOpen size={34} weight="duotone" />
          <h2>还没有归档文件</h2>
          <p>从收件箱确认一个文件后，它会出现在这里。</p>
        </div>
      )}
    </main>
  );
}
