import assert from "node:assert/strict";

class MemoryStorage {
  #values = new Map();
  getItem(key) { return this.#values.get(key) ?? null; }
  setItem(key, value) { this.#values.set(key, String(value)); }
  removeItem(key) { this.#values.delete(key); }
  clear() { this.#values.clear(); }
}

globalThis.localStorage = new MemoryStorage();

const { backend } = await import("../.test-dist/lib/backend.js");

backend.resetDemo();
const initial = await backend.listDocuments();
assert.equal(initial.length, 4);
assert.equal(initial.filter((item) => item.status !== "archived").length, 4);

const search = await backend.searchDocuments("TypeError");
assert.equal(search.length, 1);
assert.equal(search[0].id, 2);

await assert.rejects(
  () => backend.scanDownloads(),
  /文件夹仅在桌面版可用/,
);

const duplicate = await backend.keepDuplicate(3);
assert.equal(duplicate.status, "pending");
assert.equal(duplicate.duplicateOf, undefined);

const archived = await backend.archiveDocument({
  id: 1,
  suggestedName: "2026-08-10_腾讯云_服务器发票.pdf",
  suggestedFolder: "报销/云服务/2026",
  tags: ["财务", "发票", "云服务"],
});
assert.equal(archived.document.status, "archived");
assert.equal(archived.document.tags.at(-1), "云服务");

const activity = (await backend.listActivities()).find((item) => item.id === archived.activity.id);
assert.equal(activity?.action, "archived");
assert.equal(activity?.undone, false);

const textFile = new File([
  "增值税电子普通发票\n开票日期：2026年08月12日\n深圳市腾讯计算机系统有限公司\n价税合计",
], "another-invoice.pdf", { type: "application/pdf", lastModified: Date.parse("2026-08-12T10:00:00Z") });
const [learnedImport] = await backend.importBrowserFiles([textFile]);
assert.equal(learnedImport.suggestedFolder, "报销/云服务/2026");
assert.ok(learnedImport.suggestionReasons.some((reason) => reason.includes("上次你将同类文件")));

const restored = await backend.undoActivity(archived.activity.id);
assert.equal(restored.status, "pending");
assert.equal(restored.path, "/Users/demo/Downloads/invoice_8372.pdf");

const nextSettings = await backend.saveSettings({
  ...(await backend.getSettings()),
  archiveRoot: "~/Documents/测试归档",
  inboxFolder: "~/Downloads/待整理",
  localModel: "qwen2.5:7b",
});
assert.equal(nextSettings.archiveRoot, "~/Documents/测试归档");
assert.equal(nextSettings.inboxFolder, "~/Downloads/待整理");
assert.equal((await backend.getSettings()).localModel, "qwen2.5:7b");

console.log("Backend flow tests passed (search, desktop boundary, duplicate, archive, undo, settings).");
