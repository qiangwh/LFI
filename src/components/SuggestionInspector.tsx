import { useEffect, useState } from "react";
import type { ArchiveInput, DocumentRecord } from "../types";
import {
  ArrowRight,
  Check,
  Copy,
  Folder,
  Sparkle,
  Tag,
  Trash,
  X,
} from "./Icons";

interface SuggestionInspectorProps {
  document?: DocumentRecord;
  busy?: boolean;
  onArchive: (input: ArchiveInput) => void;
  onKeepDuplicate: (id: number) => void;
  onRemoveDuplicate: (id: number) => void;
}

export function SuggestionInspector({
  document,
  busy = false,
  onArchive,
  onKeepDuplicate,
  onRemoveDuplicate,
}: SuggestionInspectorProps) {
  const [name, setName] = useState("");
  const [folder, setFolder] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");

  useEffect(() => {
    setName(document?.suggestedName || "");
    setFolder(document?.suggestedFolder || "");
    setTags(document?.tags || []);
    setTagInput("");
  }, [document]);

  if (!document) {
    return (
      <aside className="inspector inspector-empty">
        <Sparkle size={28} weight="duotone" aria-hidden="true" />
        <h2>建议会显示在这里</h2>
        <p>选择文件后，可以检查名称、标签、归档位置和判断依据。</p>
      </aside>
    );
  }

  const addTag = () => {
    const next = tagInput.trim();
    if (next && !tags.includes(next)) setTags((current) => [...current, next]);
    setTagInput("");
  };

  if (document.status === "duplicate") {
    return (
      <aside className="inspector">
        <div className="inspector-heading">
          <div>
            <p className="section-label">重复检测</p>
            <h2>内容已经存在</h2>
          </div>
          <span className="confidence duplicate-confidence"><Copy size={15} weight="bold" /> 完全相同</span>
        </div>

        <div className="duplicate-comparison">
          <div>
            <span>刚刚导入</span>
            <strong>{document.name}</strong>
            <small>{document.path}</small>
          </div>
          <ArrowRight size={18} aria-hidden="true" />
          <div>
            <span>已有文件</span>
            <strong>{document.suggestedName}</strong>
            <small>{document.suggestedFolder}</small>
          </div>
        </div>

        <div className="reason-block">
          <h3>判断依据</h3>
          <ul>
            <li><Check size={15} weight="bold" /> 文件内容哈希完全相同</li>
            <li><Check size={15} weight="bold" /> 已有文件保留了规范名称与标签</li>
            <li><Check size={15} weight="bold" /> 删除当前副本不会影响已归档文件</li>
          </ul>
        </div>

        <div className="inspector-actions stacked">
          <button
            type="button"
            className="button danger-secondary"
            disabled={busy}
            onClick={() => onRemoveDuplicate(document.id)}
          >
            <Trash size={17} weight="bold" /> 移除重复副本
          </button>
          <button
            type="button"
            className="button ghost"
            disabled={busy}
            onClick={() => onKeepDuplicate(document.id)}
          >
            仍然保留
          </button>
        </div>
        <p className="action-footnote">默认不会删除已有归档文件</p>
      </aside>
    );
  }

  return (
    <aside className="inspector">
      <div className="inspector-heading">
        <div>
          <p className="section-label">整理建议</p>
          <h2>确认后归档</h2>
        </div>
        <span className={`confidence ${document.confidence < 0.7 ? "low" : ""}`}>
          {Math.round(document.confidence * 100)}% 匹配
        </span>
      </div>

      <div className="form-block">
        <label htmlFor="suggested-name">文件名</label>
        <div className="input-with-icon">
          <input
            id="suggested-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            spellCheck={false}
          />
          <kbd>E</kbd>
        </div>
      </div>

      <div className="form-block">
        <label htmlFor="suggested-folder">归档位置</label>
        <div className="input-with-leading-icon">
          <Folder size={18} weight="duotone" aria-hidden="true" />
          <input
            id="suggested-folder"
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
            spellCheck={false}
          />
        </div>
      </div>

      <div className="form-block">
        <label htmlFor="tag-input">标签</label>
        <div className="tag-editor">
          {tags.map((tag) => (
            <span className="tag-chip" key={tag}>
              <Tag size={13} weight="fill" aria-hidden="true" />
              {tag}
              <button
                type="button"
                onClick={() => setTags((current) => current.filter((item) => item !== tag))}
                aria-label={`删除标签 ${tag}`}
              >
                <X size={12} weight="bold" />
              </button>
            </span>
          ))}
          <input
            id="tag-input"
            value={tagInput}
            onChange={(event) => setTagInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === ",") {
                event.preventDefault();
                addTag();
              }
            }}
            onBlur={addTag}
            placeholder="添加标签"
          />
        </div>
      </div>

      <div className="reason-block">
        <h3>为什么这样建议</h3>
        <ul>
          {document.suggestionReasons.map((reason) => (
            <li key={reason}>
              <Check size={15} weight="bold" aria-hidden="true" />
              <span>{reason}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="inspector-spacer" />

      <div className="inspector-actions">
        <button
          type="button"
          className="button primary"
          disabled={busy || !name.trim() || !folder.trim()}
          onClick={() => onArchive({ id: document.id, suggestedName: name.trim(), suggestedFolder: folder.trim(), tags })}
        >
          {busy ? "正在归档" : "确认归档"}
          {!busy ? <span className="button-shortcut">↵</span> : null}
        </button>
      </div>
      <p className="action-footnote">将重命名并移动文件，可随时撤销</p>
    </aside>
  );
}
