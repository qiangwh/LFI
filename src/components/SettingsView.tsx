import { useEffect, useState } from "react";
import type { AppSettings } from "../types";
import { Folder, HardDrive, ShieldCheck, Tray } from "./Icons";

interface SettingsViewProps {
  settings: AppSettings;
  onSave: (settings: AppSettings) => Promise<void>;
  onImportDownloads?: () => void;
  onChooseArchiveFolder?: () => Promise<string | undefined>;
  onChooseInboxFolder?: () => Promise<string | undefined>;
  onResetDemo?: () => void;
  desktop: boolean;
}

export function SettingsView({
  settings,
  onSave,
  onImportDownloads,
  onChooseArchiveFolder,
  onChooseInboxFolder,
  onResetDemo,
  desktop,
}: SettingsViewProps) {
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState(false);

  useEffect(() => setDraft(settings), [settings]);

  const save = async () => {
    await onSave(draft);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  return (
    <main className="single-view settings-view" id="main-content">
      <header className="single-view-header">
        <div>
          <h1>设置</h1>
          <p>所有配置和索引都只保存在这台 Mac 上。</p>
        </div>
        <button type="button" className="button primary compact" onClick={save}>
          {saved ? "已保存" : "保存设置"}
        </button>
      </header>

      <section className="settings-section" aria-labelledby="archive-settings">
        <div className="settings-section-title">
          <Folder size={21} weight="duotone" />
          <div>
            <h2 id="archive-settings">归档目录</h2>
            <p>确认归档后，文件会移动到这个目录下的分类文件夹。</p>
          </div>
        </div>
        <div className="setting-field">
          <span>根目录</span>
          <div className="folder-picker-field">
            <input
              id="archive-root"
              aria-label="归档根目录"
              value={draft.archiveRoot}
              readOnly={desktop}
              onChange={(event) => setDraft({ ...draft, archiveRoot: event.target.value })}
            />
            <button
              type="button"
              className="button secondary compact"
              disabled={!desktop || !onChooseArchiveFolder}
              onClick={async () => {
                const folder = await onChooseArchiveFolder?.();
                if (folder) setDraft((current) => ({ ...current, archiveRoot: folder }));
              }}
            >
              选择文件夹
            </button>
          </div>
        </div>
      </section>

      <section className="settings-section" aria-labelledby="import-settings">
        <div className="settings-section-title">
          <Tray size={21} weight="duotone" />
          <div>
            <h2 id="import-settings">文件进入方式</h2>
            <p>可以手动添加，也可以选择一个收件目录并监听之后出现的新文件。</p>
          </div>
        </div>
        <div className="settings-stack">
          <div className="setting-action-row">
            <span>
              <strong>扫描文件夹</strong>
              <small>
                {desktop
                  ? `当前目录：${draft.inboxFolder}`
                  : "需要启动桌面版；浏览器演示无权扫描本机文件夹。"}
              </small>
            </span>
            <div className="setting-row-actions">
              <button
                type="button"
                className="button ghost compact"
                disabled={!desktop || !onChooseInboxFolder}
                onClick={async () => {
                  const folder = await onChooseInboxFolder?.();
                  if (folder) setDraft((current) => ({ ...current, inboxFolder: folder }));
                }}
              >
                更改文件夹
              </button>
              <button
                type="button"
                className="button secondary compact"
                onClick={onImportDownloads}
                disabled={!desktop || !onImportDownloads}
              >
                扫描现有文件
              </button>
            </div>
          </div>
          <label className="toggle-row">
            <span>
              <strong>自动加入此文件夹的新文件</strong>
              <small>
                {desktop
                  ? "开启后以当前内容为基线，只加入之后新增且写入完成的文件；归档前不会移动原文件。"
                  : "桌面版可开启。浏览器演示不会读取本机文件夹。"}
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label="自动加入所选文件夹的新文件"
              checked={desktop && draft.watchDownloads}
              disabled={!desktop}
              onChange={(event) => setDraft({ ...draft, watchDownloads: event.target.checked })}
            />
          </label>
        </div>
      </section>

      <section className="settings-section" aria-labelledby="privacy-settings">
        <div className="settings-section-title">
          <ShieldCheck size={21} weight="duotone" />
          <div>
            <h2 id="privacy-settings">本地智能</h2>
            <p>规则引擎始终可用；检测到 Ollama 后，可以增强名称和分类建议。</p>
          </div>
        </div>
        <label className="setting-field" htmlFor="local-model">
          <span>Ollama 模型</span>
          <input
            id="local-model"
            value={draft.localModel}
            onChange={(event) => setDraft({ ...draft, localModel: event.target.value })}
          />
          <small>{draft.localModelAvailable ? "本地模型已连接" : "当前未检测到 Ollama，将使用可解释规则建议"}</small>
        </label>
      </section>

      <section className="settings-section data-location" aria-labelledby="data-location">
        <div className="settings-section-title">
          <HardDrive size={21} weight="duotone" />
          <div>
            <h2 id="data-location">数据位置</h2>
            <p>{draft.databasePath}</p>
          </div>
        </div>
        {!desktop && onResetDemo ? (
          <button type="button" className="button ghost compact" onClick={onResetDemo}>
            重置演示数据
          </button>
        ) : null}
      </section>
    </main>
  );
}
