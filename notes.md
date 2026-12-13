# 墨页 InkNote 1.1.3

[下载 Windows x64 安装包](https://github.com/rxwy4458/InkNote/releases/download/v1.1.3/InkNote-Setup-1.1.3-x64.exe) · [下载 Android ARM64-v8a](https://github.com/rxwy4458/InkNote/releases/download/v1.1.3/InkNote-1.1.3-arm64-v8a.apk) · [版本说明与校验值](https://github.com/rxwy4458/InkNote/releases/tag/v1.1.3)

[二维画布插件](https://github.com/rxwy4458/InkNote/releases/download/v1.1.3/InkNote-Matrix-1.1.0.inkplugin)

## 1.1.3 操作指南

- Windows 打开 PDF 或电子书，鼠标直接拖选正文，选区旁会出现「复制」「高亮」「下划线」，也可用 Ctrl+C。手写笔可直接在字上写，鼠标在空白处可用画笔，按住 Alt 也能在文字上落笔。扫描图像需要先做文字识别。
- 电子书页码旁的 A− 和 A＋会重新分页，支持方向键、单页翻页和连续滚动。字号变化时会按原文位置移动笔迹、书签和评论。跨行手绘内容可能错位，可用 Ctrl+Z 撤销。原来的书和批注仍可打开。
- Android 用手指长按 PDF 或电子书选词，拖动两端手柄调整范围。在可编辑的 PDF 页面或电子书上直接使用手写笔。电子书底部的「指写」允许手指落笔，点「完成」恢复手指选词。笔迹保存在应用本机数据中，按书的文件地址区分，重新打开同一份文件可以继续写。点「撤销」移除当前页最近的一笔。
- Windows 在直尺上方或下方落笔，贴边后会沿该边画到抬笔。拖尺身移动，拖旋转柄调角度。Android 用手指或笔沿尺边书写，双指旋转。
- Windows 点文字工具后在纸面点击，拖文本框顶部移动、拖右边调宽度。先选中文字再改字体或输入字号，单位为磅。右键或文字工具栏可选择「保留格式」或「纯文本」，快捷键为 Ctrl+V 和 Ctrl+Shift+V。
- Android 编辑文字时点字号数字直接选磅值，点粘贴图标选择「保留源格式」「仅粘贴文字」或「识别公式」。
- 源应用需要提供 HTML 才能保留富文本。支持字号、粗体、斜体、下划线、文字颜色等常用样式。复杂 Word 版式、浮动图片及宏无法完整还原。

## 阅读器实现参考

- [Mozilla PDF.js](https://github.com/mozilla/pdf.js) 提供 PDF 渲染与文字层。桌面版使用随应用打包的 TextLayer。
- [Zotero Reader](https://github.com/zotero/reader) 的选区工具与 [KOReader](https://github.com/koreader/koreader) 的长按选词手势是交互参考。

