import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Tray } from "@phosphor-icons/react";

const iconDir = new URL("../src-tauri/icons/", import.meta.url);
const iconSet = new URL("../src-tauri/icons/AppIcon.iconset/", import.meta.url);
mkdirSync(iconDir, { recursive: true });
rmSync(iconSet, { recursive: true, force: true });
mkdirSync(iconSet, { recursive: true });

const tray = renderToStaticMarkup(createElement(Tray, { size: 540, weight: "fill", color: "white" }));
const glyph = tray.replace('<svg xmlns="http://www.w3.org/2000/svg"', '<svg x="242" y="242" xmlns="http://www.w3.org/2000/svg"');
const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" rx="224" fill="#2f8a48"/>
  <rect x="28" y="28" width="968" height="968" rx="202" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="12"/>
  ${glyph}
</svg>`;

const source = new URL("../src-tauri/icons/icon.svg", import.meta.url);
writeFileSync(source, svg);

const helper = new URL("./rasterize-svg.m", import.meta.url);
const helperBinary = new URL("../.cache/rasterize-svg", import.meta.url);
mkdirSync(new URL("../.cache/", import.meta.url), { recursive: true });
const compile = spawnSync("xcrun", ["clang", "-fobjc-arc", "-framework", "Foundation", "-framework", "AppKit", helper.pathname, "-o", helperBinary.pathname], { stdio: "inherit" });
if (compile.status !== 0) process.exit(compile.status ?? 1);

const master = new URL("../src-tauri/icons/icon-1024.png", import.meta.url);
const raster = spawnSync(helperBinary.pathname, [source.pathname, master.pathname, "1024"], { stdio: "inherit" });
if (raster.status !== 0) process.exit(raster.status ?? 1);
copyFileSync(master, new URL("../src-tauri/icons/icon.png", import.meta.url));

const sizes = [16, 32, 128, 256, 512];
for (const size of sizes) {
  const regular = new URL(`../src-tauri/icons/AppIcon.iconset/icon_${size}x${size}.png`, import.meta.url);
  const retina = new URL(`../src-tauri/icons/AppIcon.iconset/icon_${size}x${size}@2x.png`, import.meta.url);
  for (const [path, pixels] of [[regular, size], [retina, size * 2]]) {
    const result = spawnSync("sips", ["-z", String(pixels), String(pixels), master.pathname, "--out", path.pathname], { stdio: "inherit" });
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}

const icnsEntries = [
  ["icp4", "icon_16x16.png"],
  ["icp5", "icon_32x32.png"],
  ["icp6", "icon_32x32@2x.png"],
  ["ic07", "icon_128x128.png"],
  ["ic08", "icon_256x256.png"],
  ["ic09", "icon_512x512.png"],
  ["ic10", "icon_512x512@2x.png"],
];
const chunks = icnsEntries.map(([type, name]) => {
  const data = readFileSync(new URL(`../src-tauri/icons/AppIcon.iconset/${name}`, import.meta.url));
  const chunk = Buffer.alloc(8 + data.length);
  chunk.write(type, 0, 4, "ascii");
  chunk.writeUInt32BE(chunk.length, 4);
  data.copy(chunk, 8);
  return chunk;
});
const totalLength = 8 + chunks.reduce((sum, chunk) => sum + chunk.length, 0);
const header = Buffer.alloc(8);
header.write("icns", 0, 4, "ascii");
header.writeUInt32BE(totalLength, 4);
writeFileSync(new URL("../src-tauri/icons/icon.icns", import.meta.url), Buffer.concat([header, ...chunks], totalLength));
rmSync(iconSet, { recursive: true, force: true });
