# 收件夹

把 Downloads 变成一个可以清空的文件处理队列。

拖入 PDF、截图、文本或常见下载文件后，收件夹会在本机提取内容，给出可解释的名称、标签和归档位置建议。用户确认后才会重命名和移动文件，所有归档操作都有日志并可撤销。

> 当前版本是 macOS 优先的 MVP。浏览器模式可体验完整界面和状态循环；Tauri 桌面模式提供真实文件操作、PDF 提取、Apple Vision OCR、SQLite FTS5 全文搜索和 SHA-256 重复检测。

## 已实现功能

- 拖拽或文件选择导入
- 主动扫描现有 Downloads，预览和勾选后批量加入待确认队列
- 可选监听 Downloads，只加入开启后出现的新文件
- PDF 文本层提取，扫描 PDF 自动尝试 OCR
- 图片使用 Apple Vision 本地 OCR
- 中文/英文可解释分类规则
- 可选 Ollama 本地模型增强低置信度建议
- 文件名、标签和归档位置编辑
- 从确认过的归档位置中学习同类文件的目录偏好
- SHA-256 重复文件检测
- SQLite + FTS5 全文索引
- 不覆盖同名文件的安全归档
- 归档日志和 `Command Z` 撤销
- 重复副本通过 macOS 原生文件 API 移入系统废纸篓
- `J` / `K`、`E`、`Enter`、`Command K` 键盘路径
- 深色、浅色和跟随系统主题
- 浏览器演示的加载、空、错误、重复和成功状态

## 产品边界

收件夹不是 Finder 替代品，也不是重型知识库。它只解决文件从“刚下载、名字混乱、找不到去向”变成“名称清楚、位置明确、全文可搜”的过程。

第一版不会：

- 自动扫描整个磁盘
- 未经确认移动或删除普通文件
- 将文件或 OCR 内容上传云端
- 提供跨设备同步
- 用聊天界面替代文件处理流程

## 技术结构

```text
React UI
  ├─ 浏览器演示适配层（localStorage / 内存）
  └─ Tauri invoke
       ├─ Rust 文件管线
       │    ├─ SHA-256 重复检测
       │    ├─ 可解释分类规则
       │    ├─ 可选 Ollama 增强
       │    └─ 安全移动与撤销
       ├─ SQLite + FTS5
       ├─ macOS 主进程原生选择器（NSOpenPanel）
       └─ macOS 原生提取器
            ├─ PDFKit
            └─ Vision OCR
```

关键文件：

- [`src/App.tsx`](src/App.tsx)：应用状态、快捷键和主流程
- [`src/lib/backend.ts`](src/lib/backend.ts)：浏览器演示与 Tauri 的统一接口
- [`src/lib/suggestions.ts`](src/lib/suggestions.ts)：前端演示分类规则
- [`src-tauri/src/lib.rs`](src-tauri/src/lib.rs)：导入、归档、重复检测和撤销
- [`src-tauri/src/database.rs`](src-tauri/src/database.rs)：SQLite 模型与 FTS5 搜索
- [`src-tauri/native/FileInboxExtractor.m`](src-tauri/native/FileInboxExtractor.m)：PDFKit / Vision 原生提取器
- [`src-tauri/native/FolderPicker.m`](src-tauri/native/FolderPicker.m)：在 Tauri 主进程内打开文件和文件夹选择器
- [`PRODUCT.md`](PRODUCT.md) 与 [`DESIGN.md`](DESIGN.md)：产品边界与设计系统

## 环境要求

### 浏览器演示

- Node.js 20 或更高版本
- npm 10 或更高版本

### macOS 桌面版

- macOS 12 或更高版本
- Xcode Command Line Tools
- Rust stable
- Node.js 20 或更高版本

可选：

- [Ollama](https://ollama.com/) 和一个本地模型，例如 `qwen2.5:3b`

没有 Ollama 时，应用会自动使用本地规则，不影响导入、OCR、标签和搜索。

## 运行浏览器演示

```bash
cd local-file-inbox
npm install
npm run dev
```

打开 [http://127.0.0.1:1420](http://127.0.0.1:1420)。

浏览器无权读取 PDF 和图片中的系统内容，因此浏览器演示只对纯文本文件做实际提取；PDF/图片会展示桌面版能力说明。界面自带一组中文示例数据，搜索、重复判断、归档和撤销均可交互。

## 运行 macOS 桌面版

安装 Rust：

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

安装依赖并启动：

```bash
cd local-file-inbox
npm install
./scripts/build-native.sh
npm run icon
npm run desktop
```

如果刚安装完 Rust 后仍提示找不到 `cargo`，先在当前终端执行：

```bash
source "$HOME/.cargo/env"
cargo --version
```

`npm run desktop` 会先启动 Vite，等待 `127.0.0.1:1420` 可用，再运行 Tauri Rust 进程；退出桌面应用时会一并清理开发服务。

### 导入 Downloads 里的历史文件

启动桌面版后，进入“设置 → 文件进入方式”，可以先选择 Downloads 或其他收件文件夹，再点击“扫描现有文件”。应用只扫描所选目录顶层的普通文件，并先展示类型、大小、修改时间和内容提取能力：

- PDF、图片和常见文本/代码文件默认勾选，可在本机提取文字。
- ZIP、视频、XLSX 等当前只能索引文件信息，默认不勾选，仍可手动选中加入队列。
- 隐藏文件、未完成下载文件，以及路径已经存在于收件箱中的文件会自动排除。

macOS 首次访问 Downloads 或 Documents 时会显示系统授权提示。如果权限之前被拒绝，可直接在错误界面点击“选择文件夹”，通过原生文件夹选择器重新授权；归档根目录也可在设置页用按钮选择。

点击“加入队列”只会进行本地内容提取、分类和索引；文件仍留在 Downloads。只有之后逐个确认归档时，应用才会重命名和移动文件。

## 构建

前端生产构建：

```bash
npm run build
```

桌面安装包：

```bash
./scripts/build-native.sh
cargo build --release --manifest-path src-tauri/Cargo.toml
```

如需标准 `.app` / `.dmg` 打包流程，可安装 Tauri CLI 后运行：

```bash
cargo install tauri-cli --version '^2'
cargo tauri build
```

## 测试

```bash
npm test
```

覆盖内容：

- 中文发票、终端错误和未知文件的分类建议
- 文件尺寸与类型识别
- 全文搜索
- 重复文件确认
- 归档和撤销状态循环
- 设置保存

Rust 规则测试：

```bash
cargo test --manifest-path src-tauri/Cargo.toml
```

如果只想验证不依赖第三方 crate 的 Downloads 监听状态机：

```bash
rustc --edition 2021 --test src-tauri/src/watcher.rs -o /tmp/file-inbox-watcher-tests
/tmp/file-inbox-watcher-tests
```

## 本地数据位置

桌面版默认把索引保存在：

```text
~/Library/Application Support/com.local.fileinbox/inbox.sqlite3
```

默认归档目录：

```text
~/Documents/收件夹归档
```

两者都可以在设置界面查看或修改。文件正文只写入本机 SQLite，不会通过网络发送。只有用户启用并运行 Ollama 时，低置信度文本才会发往 `127.0.0.1:11434` 的本地模型服务。

## 已知限制

- 当前原生提取器只构建当前 Mac 架构；发布 universal binary 时需要分别构建 arm64 和 x86_64。
- Vision OCR 的实际运行依赖 macOS 图形/识别服务。在严格沙箱或无图形会话中可能只能验证编译，应用会降级为仅索引文件信息，不会阻塞导入。
- FTS5 对中文查询提供 `LIKE` 回退，MVP 尚未集成中文分词器。
- 浏览器演示使用本地示例数据，不会移动真实文件。
- Downloads 监听采用轻量轮询，应用退出后不会继续运行；第一版没有自然语言问答。
- 历史文件导入只扫描所选目录的顶层文件，不递归读取其中的文件夹。

## 安全原则

- 归档前由用户确认。
- 同名目标自动增加序号，不覆盖现有文件。
- 跨磁盘移动采用复制、删除、失败回滚。
- 撤销前检查原位置和目标文件状态。
- 只有内容哈希完全相同的文件可以从重复界面移入废纸篓。
- 目录建议必须是安全相对路径，文件名不能包含路径分隔符。

## 下一步

1. 从用户修改中继续学习文件命名格式。
2. 为 OCR 失败提供单文件重试和语言选择。
3. 增加目录选择器与 Finder 中显示。
4. 增加登录项和原生文件系统事件监听选项。
5. 使用嵌入模型提供自然语言搜索，并继续保持完全本地。
