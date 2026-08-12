import type { ActivityRecord } from "../types";
import { ArrowCounterClockwise, Check, ClockCounterClockwise } from "./Icons";

interface ActivityViewProps {
  activities: ActivityRecord[];
  onUndo: (activityId: number) => void;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function ActivityView({ activities, onUndo }: ActivityViewProps) {
  return (
    <main className="single-view" id="main-content">
      <header className="single-view-header">
        <div>
          <h1>操作记录</h1>
          <p>每次重命名和移动都有记录，可以安全撤销。</p>
        </div>
      </header>

      {activities.length ? (
        <div className="activity-list">
          {activities.map((activity) => (
            <div className="activity-row" key={activity.id}>
              <span className={`activity-icon ${activity.action}`}>
                {activity.action === "undone" ? (
                  <ArrowCounterClockwise size={19} weight="bold" />
                ) : activity.action === "archived" ? (
                  <Check size={19} weight="bold" />
                ) : (
                  <ClockCounterClockwise size={19} />
                )}
              </span>
              <div className="activity-copy">
                <strong>{activity.title}</strong>
                <span>{activity.detail}</span>
                {activity.toPath ? <small>{activity.toPath}</small> : null}
              </div>
              <time>{formatDate(activity.createdAt)}</time>
              {activity.action === "archived" && !activity.undone ? (
                <button type="button" className="button ghost compact" onClick={() => onUndo(activity.id)}>
                  撤销
                </button>
              ) : (
                <span className="activity-done">{activity.undone ? "已撤销" : ""}</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="large-empty">
          <ClockCounterClockwise size={34} weight="duotone" />
          <h2>还没有操作记录</h2>
          <p>归档文件后，这里会保留完整的前后路径。</p>
        </div>
      )}
    </main>
  );
}
