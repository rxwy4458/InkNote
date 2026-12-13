# 墨页 InkNote 1.1.2

[下载 Windows x64 安装包](https://github.com/rxwy4458/InkNote/releases/download/v1.1.2/InkNote-Setup-1.1.2-x64.exe) · [下载 Android ARM64-v8a](https://github.com/rxwy4458/InkNote/releases/download/v1.1.2/InkNote-1.1.2-arm64-v8a.apk) · [版本说明与校验值](https://github.com/rxwy4458/InkNote/releases/tag/v1.1.2)

[二维画布插件](https://github.com/rxwy4458/InkNote/releases/download/v1.1.2/InkNote-Matrix-1.1.0.inkplugin)

## 1.1.2 操作指南

- Windows 打开已导入的电子书，点页码旁的「阅读 Aa」，用 A− 和 A＋调整字号。可选左右翻页或连续滚动，支持方向键和滚轮。点「笔记」返回原批注页面。
- Windows 在 PDF、电子书或普通笔记的页码旁点「选字」，拖选后按 Ctrl+C。在笔记中按 Ctrl+V 添加文本框，或在正在编辑的正文里粘贴。扫描图片需要先做 OCR。
- Android 在文档操作菜单点「选取文字」后拖选 PDF 或长按正文，点复制。再到目标笔记使用「粘贴文字」。
- Android 在新建菜单点「电子书阅读」，选择 EPUB、UTF-8 TXT 或未加密的 PalmDOC 兼容 MOBI、AZW、AZW3 文件。阅读器显示提取的正文，支持选字、记住阅读位置、上一页、下一页和字号调节。暂不还原复杂排版、插图及 HUFF/CDIC 压缩书籍。Windows 打开 Kindle 格式需要本机安装 Calibre。


- Windows 的横线、方格、点阵和空白纸从顶部开始留给书写。笔记名称仍在标签页中，自由笔记保留可编辑标题与日期。
- Windows 点一下当前画笔或点笔栏的调节按钮，选择钢笔、虚线、书法、速度或渐细笔。直尺可以拖动，拖旋转柄或用双指可转动，滚轮微调角度。更多工具中有自由套索、胶带、插入空间、图片和截图。
- 在普通纸张上点两次文字工具，选择「整页正文」或「自由文本框」。正文可以设页边距，结束编辑时按纸张高度续页。点已有文字可继续编辑。文本框可拖动和改变宽度。
- 两端点加页按钮会在当前页后插入同样尺寸和纸纹的空页，直接跳过去。连续滚动时在最后一页继续上拉，松开追加空页并保持当前位置。Windows 也可以滚轮下滚追加。无限画布直接延展。
- Android 二维画布使用常规笔栏。左下的方块切换模板，右边的方块切换图层，按住滑过方块可快速预览。双击图层可让底稿常驻。切换到其他层时，底稿依然可见。

## 使用

Windows 的「我的文档」是根目录。在文件夹中新建内容会自动放进当前目录。点文件夹旁的「…」可以创建子文件夹、改名、移动或删除。删除文件夹会将笔记和子文件夹移到上一级。搜索可从根目录查找全部笔记。

两端均可直接新建二维模板画布。横向切换模板，纵向切换图层。锁定层保持可见，分叉复制锁定层，合并将草稿写入锁定层。Windows 在设置的插件管理中从文件安装，Android 在偏好设置的「二维画布插件」中导入。导入后新建画布试用线稿、配色和三层预设。Android 读取包内 mobile.json 的预设。插件沿用 1.1.0 格式，已安装的用户可直接使用。运行 python3 scripts/matrix-package.py 可生成安装包和供旧版兼容用的网页资源。

文档库中点「新建」，选择笔记本、快速笔记、自由笔记、讨论帖或无限画布。自由笔记保留左上边界，向右下延伸。无限画布可向四周扩展。纸纹提供空白、横线、方格和点阵。

进入「偏好设置 → 模板管理」，选择导入或导出，勾选模板并确认。单个模板使用 .gnxt，多个模板打包成 .gnxtpack。模板保存样式或讨论提纲，不会同步笔记内容。Android 在新建笔记本中点「选模板」，Windows 选好文档类型后选模板。

## 工程

| 目录 | 用途 |
| --- | --- |
| [android/](android/) | Android 原生版，基于 GoodNotesX 7，Android Studio 使用 JDK 17 |
| [windows/](windows/) | Windows 独立文档库、模板、编辑器入口和样式 |
| [desktop/](desktop/) | Electron 宿主、文件访问和桌面集成 |
| [app/](app/) | 桌面和旧移动入口使用的共享绘制、PDF、存储及插件代码 |
| [mobile/](mobile/) | 原墨页移动端，单独维护 |

在根目录运行 npm install、npm start 启动 Windows 版，npm run dev 预览界面。npm run check 和 npm test 检查脚本与模块。构建命令为 npm run dist:win -- --publish never。Android 从 android/ 运行 bash gradlew :app:testDebugUnitTest :app:assembleRelease。发布时验证签名和 ARM64 架构。

Windows 保留原用户资料目录。Android 正式版可与 GoodNotesX 调试版并存，请保留原笔记和备份。

[开发交接](docs/MODULES.md) · [模板示例](docs/templates) · [旧版文档](docs/legacy-0.7.md) · [许可证](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md)
