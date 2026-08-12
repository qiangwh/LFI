import type { AppView } from "../types";
import {
  ArchiveBox,
  ClockCounterClockwise,
  Command,
  GearSix,
  ShieldCheck,
  Tray,
} from "./Icons";

interface SidebarProps {
  view: AppView;
  pendingCount: number;
  onViewChange: (view: AppView) => void;
}

const NAV_ITEMS = [
  { view: "inbox" as const, label: "收件箱", icon: Tray },
  { view: "library" as const, label: "已归档", icon: ArchiveBox },
  { view: "activity" as const, label: "操作记录", icon: ClockCounterClockwise },
];

export function Sidebar({ view, pendingCount, onViewChange }: SidebarProps) {
  return (
    <aside className="sidebar" aria-label="主导航">
      <div className="window-drag-region" data-tauri-drag-region />
      <div className="brand-lockup">
        <div className="brand-mark" aria-hidden="true">
          <Tray size={21} weight="fill" />
        </div>
        <div>
          <strong>收件夹</strong>
          <span>本地文件处理站</span>
        </div>
      </div>

      <nav className="primary-nav">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const selected = view === item.view;
          return (
            <button
              type="button"
              key={item.view}
              className="nav-item"
              aria-current={selected ? "page" : undefined}
              onClick={() => onViewChange(item.view)}
            >
              <Icon size={19} weight={selected ? "fill" : "regular"} aria-hidden="true" />
              <span>{item.label}</span>
              {item.view === "inbox" && pendingCount > 0 ? (
                <span className="nav-count" aria-label={`${pendingCount} 个待处理文件`}>
                  {pendingCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-spacer" />

      <div className="privacy-note">
        <ShieldCheck size={18} weight="duotone" aria-hidden="true" />
        <div>
          <strong>完全在本机处理</strong>
          <span>文件内容不会上传</span>
        </div>
      </div>

      <button
        type="button"
        className="nav-item settings-nav"
        aria-current={view === "settings" ? "page" : undefined}
        onClick={() => onViewChange("settings")}
      >
        <GearSix size={19} weight={view === "settings" ? "fill" : "regular"} aria-hidden="true" />
        <span>设置</span>
      </button>

      <div className="shortcut-hint" aria-label="使用 Command K 搜索">
        <Command size={13} aria-hidden="true" /> K 搜索
      </div>
    </aside>
  );
}
