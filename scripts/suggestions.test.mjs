import assert from "node:assert/strict";
import { applyFolderPreference, createLocalSuggestion, formatBytes, kindFromExtension, preferenceSignature } from "../.test-dist/lib/suggestions.js";

const invoice = createLocalSuggestion({
  name: "invoice_8372.pdf",
  text: "增值税电子普通发票\n开票日期：2026年08月10日\n深圳市腾讯计算机系统有限公司\n价税合计",
});
assert.equal(invoice.folder, "财务/发票/2026");
assert.ok(invoice.tags.includes("发票"));
assert.ok(invoice.suggestedName.includes("2026-08-10"));
assert.ok(invoice.confidence > 0.8);

const terminalError = createLocalSuggestion({
  name: "Screenshot 2026-08-11.png",
  text: "TypeError: Cannot read properties of undefined\nStack trace",
  modifiedAt: "2026-08-11T10:30:00Z",
});
assert.equal(terminalError.folder, "开发/错误记录/2026");
assert.deepEqual(terminalError.tags, ["开发", "错误记录"]);

const fallback = createLocalSuggestion({
  name: "download(3).pdf",
  text: "一些没有明确类别的内容",
  modifiedAt: "2026-07-03T00:00:00Z",
});
assert.equal(fallback.folder, "资料/待分类/2026");
assert.ok(fallback.confidence < 0.7);
assert.ok(fallback.reasons.includes("暂未识别到稳定的业务类别"));

const learned = applyFolderPreference(invoice, [{
  signature: preferenceSignature(invoice.kind, invoice.tags),
  folder: "报销/云服务/2026",
  useCount: 2,
  updatedAt: "2026-08-12T10:00:00Z",
}]);
assert.equal(learned.folder, "报销/云服务/2026");
assert.ok(learned.reasons.some((reason) => reason.includes("2 次")));

assert.equal(kindFromExtension(".pdf"), "pdf");
assert.equal(kindFromExtension(".png"), "image");
assert.equal(kindFromExtension(".md"), "text");
assert.equal(formatBytes(1024), "1.0 KB");
assert.equal(formatBytes(2 * 1024 * 1024), "2.0 MB");

console.log("Suggestion tests passed (9 assertions groups).");
