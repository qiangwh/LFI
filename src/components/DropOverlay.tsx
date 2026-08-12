import { File, ShieldCheck } from "./Icons";

export function DropOverlay() {
  return (
    <div className="drop-overlay" role="status" aria-live="polite">
      <div className="drop-panel">
        <File size={38} weight="duotone" />
        <h2>松手加入收件箱</h2>
        <p>支持 PDF、截图、文本和常见下载文件</p>
        <span><ShieldCheck size={15} weight="fill" /> 仅在本机读取</span>
      </div>
    </div>
  );
}
