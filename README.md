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