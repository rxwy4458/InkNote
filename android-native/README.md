# 墨页 Android 原生界面模块

这个工程提供墨页 InkNote 0.7.0 风格的 Android 原生笔记库和编辑器界面。它是供笔记应用接入的 `:ui` 库模块。完整应用还需要接入笔迹引擎、文档存储与各功能的实现。

## 已实现

- 笔记库的分类侧栏、顶部搜索、五个新建入口、卡片和列表切换。可以按类别、文件夹、收藏和最近打开筛选，也可以搜索宿主提供的正文索引。
- 编辑器的标签栏、页缩略图、页码和缩放控件。浮动工具栏可选底部、顶部、左侧或右侧。
- 二维模板编辑器的横向模板与纵向图层控件，支持蓝色选中状态与金色锁定状态。
- 复用原版的浅色和深色薰衣草配色、图标、字形和图标字体。原生控件的尺寸按 dp 还原，中文缺失的字形由 Android 系统字体补齐。

## 迁入范围

根据需求，I（AI 助手）、J（学习工具与素材）与 K（账号与笔记隐私）已从功能范围删去。

| 原编号 | 集成范围 |
| --- | --- |
| A | 笔记库、文件夹、笔记操作、废纸篓和搜索 |
| B | 新建、导入、无限白板、纸张和封面 |
| C | 手写工具、笔刷、手势和触控笔 |
| D | 内容编辑、文本框、图片、表格、链接和遮挡胶带 |
| E | 页面、图层、书签、大纲与历史版本 |
| F | PDF 阅读与批注、多标签、分屏、浏览器与视频 |
| G | 导出、本地备份与网盘同步 |
| H | 录音、语音笔记和转写 |
| L | 主题、界面与帮助 |
| M | 会员、广告和活动。新应用的购买与广告配置需要独立接入 |

笔记库和编辑器的控件只负责界面状态与回调。宿主提供文稿数据、纸张缩略图和实际操作。图层锁定用于编辑器内的模板底稿管理。

## 静态逆向结果

样本为 Android Freenotes 3.27.1，版本码 260。

| 证据 | 能确认的事 |
| --- | --- |
| 主 APK 的清单要求 OpenGL ES 3.2，可直接读取的 DEX 主要是网易加固的启动代码 | 发布包包含原生绘图组件。完整的 Android 层调用逻辑没有以普通 DEX 提供 |
| `META-INF/androidx.graphics_graphics-core.version` 值为 `1.0.3`，并有 `androidx.graphics` 的 JNI 符号 | AndroidX Graphics Core 1.0.3 是可从官方仓库重新引入的图形依赖 |
| ARM64 分包的 `libclipper2.so` 依赖 GLES，并导出 `com.wsc.notepadRender` 下的笔画采样、顶点缓冲、遮罩与橡皮擦接口 | 包中含 Freenotes 自己的笔迹处理与 GPU 绘图模块，完整调用契约和笔刷参数没有作为 SDK 提供 |
| ARM64 分包的 `libtrack_prediction.so` 含 `com.vivo.trackpredictor` 的 JNI 接口 | 包中含 vivo 的预测实现。无法凭静态文件确认其启用条件或设备覆盖范围 |

把原笔迹引擎接到墨页界面仍需要 Freenotes 的可授权源工程或独立 SDK，以及初始化、触控输入、绘制和笔迹序列化的接口说明。AndroidX Graphics Core 能复用公开图形层，原笔画算法和触控笔适配仍由其宿主实现决定。

## 集成

在 Android Studio 中打开项目，使用 Android SDK 36、Gradle 8.13 和 JDK 17 或兼容版本构建 `:ui:assembleDebug`。最低系统版本为 Android 10（API 29）。

1. 由应用宿主创建 `InkNoteLibraryView` 并实现 `Actions`。通过 `setLibrary` 更新文档和文件夹列表。
2. 宿主通过 `InkNoteEditorView.setInkSurface(View)` 挂载 Android 原生画布，并通过 `setTabs`、`setPages`、`setTool`、`setMatrix` 同步界面状态。
3. 触控笔输入在原生画布处理。宿主负责引擎的初始化、生命周期、绘图与保存，并在目标平板测量跟笔延迟。

项目采用 InkNote 附带的 MIT 许可。随包两套字体的许可保存在 `licenses/`。字体从 WOFF2 转为 Android 可加载的 TTF，保留了原 glyph 映射。

## 验证情况

本地校验了 Java 源码语法、XML 资源、字体和 40 个界面图标。笔记库筛选、搜索和排序通过了 8 项状态检查。当前环境缺少 Android SDK 和 Gradle，尚未生成 AAR 或 APK，也未测量设备延迟。

GitHub Actions 在 `android-native` 分支运行笔记库状态检查和 `:ui:assembleRelease`。构建产物 `InkNote-Native-UI-AAR` 包含 `ui-release.aar`，供 Android 宿主工程依赖。
