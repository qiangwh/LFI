import type { DocumentRecord, PreviewPayload } from "../types";
import { formatBytes } from "../lib/suggestions";
import { FileTypeIcon } from "./FileTypeIcon";
import { HardDrive, ShieldCheck } from "./Icons";

interface DocumentPreviewProps {
  document?: DocumentRecord;
  preview?: PreviewPayload;
  loading?: boolean;
}

export function DocumentPreview({ document, preview, loading = false }: DocumentPreviewProps) {
  if (!document) {
    return (
      <main className="preview-panel preview-empty" id="main-content">
        <div>
          <HardDrive size={32} weight="duotone" aria-hidden="true" />
          <h2>选择一个文件开始处理</h2>
          <p>文件内容、原始信息和本地提取结果会显示在这里。</p>
        </div>
      </main>
    );
  }

  return (
    <main className="preview-panel" id="main-content">
      <header className="preview-toolbar">
        <div className="preview-title">
          <FileTypeIcon kind={document.kind} size={18} />
          <span title={document.name}>{document.name}</span>
        </div>
        <span className="local-badge"><ShieldCheck size={15} weight="fill" /> 本机读取</span>
      </header>

      <div className="preview-stage">
        {loading ? <div className="preview-loading skeleton" aria-label="正在生成预览" /> : null}
        {!loading && preview?.kind === "image" && preview.dataUrl ? (
          <img src={preview.dataUrl} alt={`${document.name} 的预览`} className="image-preview" />
        ) : null}
        {!loading && preview?.kind !== "image" ? (
          <article className={`document-sheet ${document.kind === "image" ? "terminal-sheet" : ""}`}>
            <div className="sheet-topline">
              <span>{document.kind === "pdf" ? "提取的文档内容" : "识别的图片文字"}</span>
              <span>{document.pageCount ? `${document.pageCount} 页` : document.extractionMethod}</span>
            </div>
            {document.kind === "image" ? (
              <pre>{preview?.text || document.extractedText}</pre>
            ) : (
              <div className="extracted-document">
                {(preview?.text || document.extractedText).split(/\r?\n/).map((line, index) =>
                  line.trim() ? <p key={`${index}-${line.slice(0, 12)}`}>{line}</p> : <br key={index} />,
                )}
              </div>
            )}
          </article>
        ) : null}
      </div>

      <footer className="preview-metadata">
        <span>{formatBytes(document.size)}</span>
        <span>{document.kind === "pdf" && document.pageCount ? `${document.pageCount} 页` : document.mimeType}</span>
        <span>{document.extractionMethod}</span>
      </footer>
    </main>
  );
}
