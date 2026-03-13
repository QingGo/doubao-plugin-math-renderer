# Doubao Plugin Math Renderer Fix

这是一个旨在修复 **豆包浏览器插件** 在使用“划词搜索/解释”功能时无法正确渲染数学公式（LaTeX）的问题。通过安装此油猴脚本，可以显著提升数学公式在划词弹窗中的显示效果。

## 问题背景

目前，豆包网页插件在处理包含 LaTeX 语法的数学公式时存在渲染失效的情况，导致公式以源码形式显示，影响阅读体验。

## 解决方案

本项目提供了一个油猴脚本 (`tampermonkey-scripy.js`)，通过对划词解释弹窗中的公式内容进行解析与渲染，确保数学公式能够以清晰、美观的方式呈现。

## 安装指南

1.  安装 [Tampermonkey](https://www.tampermonkey.net/) 浏览器扩展。
2.  下载或复制代码仓库中的 `tampermonkey-scripy.js`。
3.  在 Tampermonkey 控制面板中新建脚本，并将代码导入/粘贴。
4.  保存并刷新相关页面，即可生效。

## 效果对比

### 修复前
![before](./images/before.png)

### 修复后
![after](./images/after.png)

## ⚙️ 运行机制 (Workflow)

脚本的执行流程被设计为高度防御性和非阻塞式的，具体步骤如下：

1. **轮询监听 (Polling Observer)**
脚本加载后，不会粗暴地一次性执行，而是设定定时器（默认 800ms），持续监听页面上 `<doubao-ai-csui>` 宿主元素的变化，捕捉动态生成的对话内容。
2. **引擎侦测与注入 (Engine Detection & Injection)**
* **侦测**：优先寻找全局对象 `window.katex` 或 `window.MathJax.typesetPromise`（v3 版本）。
* **等待**：如果未找到，脚本会主动休眠 800ms，给宿主网站自带的异步脚本一点加载时间，避免抢跑。
* **注入**：如果仍无可用引擎，脚本会尝试安全加载外部的 MathJax v3。为了防止与宿主网站原有的 MathJax (如旧版 v2) 产生全局变量冲突，脚本会通过 `CustomMathJax` 对象进行隔离注入和调用。


3. **Shadow DOM 穿透与节点筛选 (DOM Traversal)**
获取目标宿主元素的 `shadowRoot`，提取所有带有 `.math-inline` 类名且未被打上 `data-doubao-math-rendered` 标记的原始节点。
4. **预处理与清洗 (Sanitization)**
剥离多余的普通括号，并利用正则表达式智能判断该公式是行内公式（Inline）还是块级公式（Display），重新用标准的 `\(` 或 `\[` 进行包裹。
5. **隔离渲染与标记 (Isolated Rendering)**
* **若使用 KaTeX**：动态将 KaTeX 的 CSS 注入到 Shadow DOM 中以保证样式生效。强制设置 `output: 'html'` 进行渲染，并将结果替换回原节点。
* **若使用 MathJax**：直接将节点数组交由 MathJax v3 的 `typesetPromise` 在 Shadow 树中进行批量渲染。
渲染成功后，为节点打上完成标记，避免重复计算。



---

## 🔬 技术原理 (Technical Details)

### 1. 为什么传统的 MathJax v2 会失效？

传统的 MathJax v2 在渲染时，习惯于在 `document.head` 集中注入样式，并在整个 `document.body` 中搜索节点。但 **Shadow DOM 具有天然的封装性（Encapsulation）**，外部的 CSS 无法影响 Shadow 树内部，外部的 JS 默认也无法轻易 querySelector 到内部的节点。
**解决方案**：本脚本强制废弃 v2，转而使用自带 Shadow DOM 支持的 MathJax v3，或者采用生成内联 DOM 结构的 KaTeX。

### 2. MathML 重影现象的根源

KaTeX 的默认配置 `output: 'htmlAndMathml'` 出于无障碍（a11y）考虑，会同时生成用于视觉呈现的 HTML 和用于屏幕阅读器的 MathML。正常情况下，KaTeX 的 CSS 会将 MathML 模块隐藏（`display: none`）。但在 Shadow DOM 中，如果遗漏了 CSS 注入，这段包含着“原始公式字符串”的 MathML 就会暴露出来，导致视觉上出现原公式和渲染公式并存的“重影”。
**解决方案**：将配置强制改为 `output: 'html'`，从根源上剔除 MathML 节点，并动态向 Shadow Root 注入样式表。
