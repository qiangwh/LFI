<!-- SEED: implementation tokens are defined below and should be re-audited after the first browser pass. -->
---
name: 收件夹
description: 面向 macOS 个人知识工作者的安静、本地优先文件处理界面。
colors:
  canvas: "oklch(1 0 0)"
  surface: "oklch(0.972 0.006 145)"
  ink: "oklch(0.205 0.018 145)"
  muted: "oklch(0.49 0.015 145)"
  primary: "oklch(0.57 0.16 145)"
  primary-soft: "oklch(0.94 0.035 145)"
  border: "oklch(0.89 0.009 145)"
typography:
  ui: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif'
  mono: '"SFMono-Regular", "SF Mono", ui-monospace, monospace'
rounded:
  control: "10px"
  panel: "14px"
spacing:
  base: "4px"
---

# Overview

**Creative North Star: “安静的分拣台”。** 用户像清邮件一样逐个处理下载文件。界面借用 Finder 的文件直觉、Raycast 的键盘速度和 Notion 的低学习成本，但不复制任何一款产品的外观。

**The Task First Rule.** 当前文件、智能建议和确认动作必须在两秒内被看懂。装饰不得与这三者争夺注意力。

**The Local Proof Rule.** 界面持续说明数据在本机处理，并为每条建议展示具体依据。隐私不是营销口号，而是可感知的产品状态。

# Colors

采用 Restrained 策略。中性表面承担绝大多数面积，茎绿色只用于主操作、当前选择、焦点和成功状态。错误与警告使用独立语义色，但不参与品牌装饰。

**The Rare Green Rule.** 如果一个绿色元素既不是操作、选择、焦点也不是成功反馈，它就不应该是绿色。

深色模式使用同一绿色色相，层级通过表面亮度而非大面积阴影区分。

# Typography

使用 macOS 系统字体栈，让工具与系统环境自然衔接并避免字体加载造成的跳动。固定字号体系用于稳定信息密度：12px 元数据、14px 控件、16px 正文、20px 区域标题、24px 页面标题。

**The One Family Rule.** 除路径、快捷键和文件尺寸等机器数据使用等宽字体外，不引入第二套字体。

# Elevation

默认扁平。侧栏、队列和检查器通过表面色与单条发丝线分区。仅拖拽覆盖层、弹出菜单和临时通知使用小范围阴影，模糊半径不超过 8px。

**The No Floating Cards Rule.** 文件行、解释列表和设置项不使用悬浮卡片；空间、对齐和分隔线已经足够表达层级。

# Components

- 主按钮：10px 圆角、单行标签、绿色实底和白色文字，按下时轻微下移。
- 次按钮：透明背景与完整发丝边框，不与主按钮竞争。
- 文件行：整行可选，选中时使用浅绿色表面和清晰文字，不使用彩色侧条。
- 标签：仅作为内容分类，使用小号文字和柔和完整边框。
- 输入框：标签始终可见，聚焦时使用 2px 绿色外环。
- 预览区：模拟一张被放在分拣台上的真实文档，但不添加装饰性纸张堆叠。
- 状态反馈：加载使用与文件行一致的骨架；错误就地说明；成功通知带撤销动作。
- 历史 Downloads 导入：使用原生对话框展示可滚动文件清单，内容可提取文件默认勾选；仅元数据类型显示明确警告且默认不选。页脚持续说明“只加入队列，不移动文件”。

# Do's and Don'ts

## Do

- 始终把当前文件的名称、内容和归档动作放在视觉主线中。
- 对命名、分类和目录建议给出可读理由。
- 为 J、K、E、Enter、Command K 和 Command Z 提供键盘路径。
- 在窄窗口中把检查器变成独立层级，而不是压扁三列。
- 在所有文件写操作前检查冲突，并保留可撤销记录。

## Don't

- 不使用通用 AI 工作台的紫色渐变、发光、玻璃卡片或聊天框。
- 不把界面做成重型知识库、Finder 克隆或统计仪表盘。
- 不使用大圆角嵌套卡片、彩色侧条和没有语义的状态点。
- 不用动画延迟用户处理文件；动效只表达选择、导入、保存和撤销状态。
- 不用“智能”“魔法”等词代替具体结果和依据。
