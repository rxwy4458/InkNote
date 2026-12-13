# 墨页 InkNote 1.1.0

[下载 Windows x64 安装包](https://github.com/rxwy4458/InkNote/releases/download/v1.1.0/InkNote-Setup-1.1.0-x64.exe) · [下载 Android ARM64-v8a](https://github.com/rxwy4458/InkNote/releases/download/v1.1.0/InkNote-1.1.0-arm64-v8a.apk) · [版本说明与校验值](https://github.com/rxwy4458/InkNote/releases/tag/v1.1.0)

[二维画布插件](https://github.com/rxwy4458/InkNote/releases/download/v1.1.0/InkNote-Matrix-1.1.0.inkplugin)

## 使用

Windows 的「我的文档」是根目录。在文件夹中新建内容会自动放进当前目录。点文件夹旁的「…」可以创建子文件夹、改名、移动或删除。删除文件夹会将笔记和子文件夹移到上一级。搜索可从根目录查找全部笔记。

两端均可直接新建二维模板画布。横向切换模板，纵向切换图层。锁定层保持可见，分叉复制锁定层，合并将草稿写入锁定层。Windows 在设置的插件管理中从文件安装，Android 在偏好设置的「二维画布插件」中导入。导入后新建画布试用线稿、配色和三层预设。Android 仅解析包内 mobile.json，使用内置渲染器。运行 python3 scripts/matrix-package.py 可从原插件生成安装包及移动端图层引擎。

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
