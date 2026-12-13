# GoodNotesX 7.1.0 GNX

偏好设置 → 模板管理 → 导入或导出，勾选一项使用 .gnxt，勾选多项使用 .gnxtpack。新建笔记本 → 选模板 → 用模板新建。自由笔记的样式在笔记设置中切换，无限画布从画布设置切换。讨论帖提纲会放进草稿。

[开发交接与模板格式](docs/MODULES.md) · [四份跨平台模板](docs/templates)

[查看 Android 构建和 APK](https://github.com/rxwy4458/GoodNotesX/actions/workflows/android.yml)

仓库中的大型解析器与原生库采用 gzip 压缩，首次 Gradle 同步会在本地解压并验证 SHA-256。

从 6.2.0 升级时，把补丁解压到包含 settings.gradle.kts 的工程根目录。完整源码可直接解压打开。工程使用 #GRADLE_LOCAL_JAVA_HOME。若旧工程仍提示 #USE_PROJECT_JDK 无效，在 Android Studio 的 Gradle JDK 下拉框中选择 Embedded JDK。已有自定义 IDE 配置时可跳过补丁中的 .idea/gradle.xml 并手动选择 JDK。

## 先试两份示例

将 docs/examples/discussion.xnote 和 docs/examples/board.xnote 复制到 Android 端的笔记目录。用分屏把光学讨论和课堂手记并排打开。没有 Android 环境时，可以用 Chrome 或 Edge 打开 app/src/main/assets/study.html。预览的四个标签分别保存各自的内容，浏览器数据存在本地，和手机笔记分开。

### 帖子与评论

1. 在文档库侧栏打开「帖子与评论」，点「新建讨论帖」。一个文件对应一个独立帖子。空白新帖可以导入 InkNote Windows 0.7 的单帖 .inknote 备份。
2. 输入标题和主楼内容，可以粘贴图片、添加多张配图、粘贴网页富文本，也可以直接写 Markdown 和 LaTeX。预览后发表。每条内容最多 12 张图，每张原图上限 12 MB。较大的图片会压缩。
3. 在底部继续写会发新楼层。点某条回复下方的「回复」即可再回一层。点父楼编号返回上文。搜索会匹配正文和图片文件名，并保留整条对话。支持目录跳转、分支折叠、置顶、标记解决、恢复草稿及撤销。
4. 导出按钮生成 InkNote v1 单帖 JSON 备份，包含已发表的文字和配图。未发表的草稿单独保存在 .xnote 中。帖子存放于本机，分享时可发送备份文件。

### 自由笔记画布

1. 在文档库点「新建 → 自由笔记画布」。首次打开时按窗口确定宽度，纵向没有预设页高。用手指在空白处拖动、鼠标滚轮滚动、双指缩放。右下角可以回顶部、适应窗口、跳到最后一条内容。
2. 选 T，在空白处点一下开始输入。点已有文字重新编辑，拖动顶部蓝条移动整块内容，拖右端双箭头改变宽度。编辑时可以切换便签底色、复制和删除。点对勾完成排版。公式在编辑时显示预览，完成后保留排版结果，源文可以再改。
3. 用虚线框工具框选多块内容和笔迹，拖动选区整体移位。要在已有笔记之间加一段内容，选上下箭头中间带横线的「插入空白」，在目标位置往下拖。起点在分界线下的文字块、图片及完整笔画会下移，跨线的笔画保留原位。
4. 在「纸张选项」切换空白、横线、方格、点阵和三种间距。红色页边线、日期时间及仅用笔绘制可独立开关。画布宽度限制和红色页边线各自独立。

### 文件和运行环境

两种新文档使用 Android 系统 WebView 加载随包离线编辑器，建议使用新版 Android System WebView。数据保存在 .xnote 的 study.json 中，支持文档快照和分屏。安卓端单份 study.json 最多 20,971,520 个 UTF-16 代码单元且 UTF-8 编码最多 40 MiB，超限会显示未保存提示。含大量图片时请分开发帖。旧版无法编辑这种新文档，旧版重存可能丢失内容。普通分页笔记的 PDF 和图片导出器不绘制新文档内容，请分享原始 .xnote 或帖子备份。6.2 的页内讨论和纵向长纸仍按原格式打开。

### 开发与验证

- study/ink 中包含用户提供的 InkNote 0.7 讨论、评论树、图片、富文本源码和依赖，授权见 study/ink/LICENSE 及 vendor/RICHTEXT-LICENSES.txt。study/forum.js 和 board.js 接入本项目的交互，StudyPane.kt 负责本地文档和文件选择。
- 修改后运行 python3 study/build.py 生成离线页面。Android 工程已包含生成文件，构建时不用安装 Node。可在项目目录用 Node 24 运行 node --test study/tests/*.mjs。部分交互测试使用模拟界面对象，检查状态、坐标和嵌入脚本。实际 WebView 键盘、手写延迟、分屏拖动、备份选择器和重开文件还需设备验证。
- 参考 [OneNote 笔记容器](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/work-with-note-containers)、[插入书写空间](https://support.microsoft.com/en-us/onenote/insert-extra-writing-space-in-onenote) 和 [Android 构建的 JDK 选择](https://developer.android.com/build/jdks)。

## 6.2 旧版功能说明

下文的长纸及页内讨论说明对应旧文档。新建入口按上面的 6.3 说明操作。


6.2 使用原工程的 Android 原生编辑器、分页文件和公式引擎，参考 InkNote Windows 0.7.0 的讨论与纸张交互。示例笔记为 `docs/examples/Series.xnote`。将它复制到手机上应用使用的笔记目录，刷新文档库后打开，即可试用长纸、公式和嵌套讨论。

| 入口 | 用法 |
| --- | --- |
| 文档库 → 新建 → 纵向长纸 | A4 宽度，初始高度为两张 A4。向下滚动接近最后一页底部时自动延长。左右纸边保持固定，仍可双指缩放。 |
| 蓝色标题栏 → 横线图标 | 选无基准线、6、8 或 10 mm。分别控制红色页边线、创建时间和自动延长。也可手动延长、回到顶部、适应宽度、复制本页。 |
| 文档库 → 新建 → 新建讨论帖 | 给笔记命名，在讨论窗口发出第一条帖子。已有笔记直接点标题栏的对话气泡，黄点表示本页有尚未解决的讨论。 |
| 标题栏 → 分屏图标 | 从已打开的标签或最近文档中选择另一份。可切换上下或左右、跟随旋转、交换位置、恢复等分。拖动中间分隔线改变比例。退出时保留当前焦点文档。 |
| 书写栏 → T | 点内页输入正文。选中文字后使用底部格式栏，点对勾完成。 |
| 书写栏 → 带框的 T | 点空白处建可移动文本框，横向拖出固定宽度，点已有框编辑，拖动可移动。长按空白处也可选“在此输入文字”。 |
| 原有无限画布 → 文字卡片 | 插入文字卡片，使用选择工具选中卡片再点文字卡片按钮即可修改。 |

### 公式

正文、文本框和长纸可以用格式栏的粘贴按钮、长按菜单、Ctrl+V 或系统粘贴。识别到的公式进入原生数学排版，点击公式内部可修改源码，将光标移出后恢复排版。若需要保留符号，在长按粘贴菜单中选“粘贴为纯文本”。下面几行可直接复制。

```text
二次方程的根是 $x=\frac{-b\pm\sqrt{b^2-4ac}}{2a}$。
\(a^2+b^2=c^2\)
\[\int_0^1 x^2\,dx=\frac{1}{3}\]
$$\sum_{k=1}^{n} k=\frac{n(n+1)}{2}$$
\frac{1}{2}
```

帖子和回复发布后会排版，编辑时保留原文。原有自由画布的形状标签和文字卡片使用纯文本。自动识别对没有定界符的内容采取保守处理。复杂宏和部分 LaTeX 环境取决于内置排版器，遇到无法识别的片段可选中后使用公式按钮。金额、代码块、路径等普通文字可选择纯文本粘贴。

### 讨论与文件

讨论属于当前页，支持多级回复、折叠、搜索、编辑、楼主帖置顶、解决和重新打开。搜索命中某个回复时会显示整个对话。删除单条评论会同时删除其下的回复，确认后可在编辑器撤销。帖子保存在本地笔记里，不会向他人发送。分享可编辑的笔记文件可携带讨论，常规 PDF、图片导出只绘制页面内容。

长纸、讨论采用原 `.xnote` 格式的可选字段。旧笔记可以打开。旧版应用重新保存时可能舍弃新字段，请用 6.2 及以上版本编辑含有长纸和讨论的笔记。普通页转换成长纸时保留内容坐标，默认关闭页头日期。恢复普通纸张时保留全部高度，避免裁切末尾内容。自动延长针对文档末页，建议使用单页长纸并按宽度阅读。横线用于视觉对齐，不会强制吸附文字。

## 试用

1. 打开文档库。点封面上的星标，在侧栏的“收藏”中查看笔记。原来置顶的文件会出现在这里。文件夹仍然可以单独固定到侧栏。
2. 点击“新建…”并选择“新建笔记本”。默认封面是经典海蓝，可切换为其他封面或选择“无封面”。“快速笔记”可以跳过模板选择。
3. 首次打开带封面的笔记会定位到内页。点击标签栏的页面按钮或侧栏按钮可以回到封面。再次打开会恢复保存的阅读位置。
4. 点击当前标签页打开重命名和关闭菜单。拖动标签可排序，拖到页面区域可以分屏。手机窄屏下，侧栏、搜索、阅读模式、书签和加页位于顶栏的页面菜单中。
5. 默认横向停靠的书写栏提供钢笔、橡皮、荧光笔、套索、形状、文本框、插入、胶带、直尺和更多工具。点选“更多工具”中的笔型后，它会出现在钢笔旁。重复点击已选中的工具可打开参数。
6. 钢笔和荧光笔分别记住颜色。先选一档粗细，再点同一档调整数值。手机窄屏下，点击调色板可展开粗细和色块。
7. 在偏好设置中自定义过工具顺序、选择了垂直或悬浮工具栏时，应用会按已有布局显示。要体验新版书写栏，请还原分页笔记工具栏的默认布局，并选顶部或底部停靠。无限画布使用独立工具栏。

## 构建

使用 JDK 17、Android SDK Platform 36、Build Tools 35.0.0 和项目自带的 Gradle Wrapper。首次构建需要能访问 Gradle、Google Maven 和 Maven Central。默认构建使用 app/src/main/jniLibs 下已提供的原生库。

### Android Studio 同步时下载 gradle-8.13-src.zip 失败

本版 Wrapper 从华为云镜像下载含源码的 Gradle 8.13 完整包，约 221 MB，并按 [Gradle 官方校验值](https://gradle.org/release-checksums/) 验证 SHA-256。第一次同步需要下载完整包，之后可复用缓存。

1. 如果沿用旧工程，将补丁中的 `gradle/wrapper/gradle-wrapper.properties` 覆盖到工程同一路径。新工程已包含修复。
2. 在 Android Studio 的 Settings → Build, Execution, Deployment → Build Tools → Gradle 中确认 Gradle 使用工程的 Wrapper，然后点击 File → Sync Project with Gradle Files。
3. 如果镜像下载也失败，可用浏览器从[华为云镜像](https://repo.huaweicloud.com/gradle/gradle-8.13-all.zip)或 [Gradle 官方站](https://services.gradle.org/distributions/gradle-8.13-all.zip)取得完整包，保存为 `C:\Gradle\gradle-8.13-all.zip`。将上述配置文件中 `distributionUrl` 一行改为 `distributionUrl=file:///C:/Gradle/gradle-8.13-all.zip`，保留校验值，再次同步。这个本地路径只适用于存放该文件的电脑。

### 编译与测试

在工程根目录运行以下命令。

```bash
bash gradlew :app:assembleDebug
bash gradlew :app:testDebugUnitTest
```

Windows 在 PowerShell 中运行以下命令。

```powershell
.\gradlew.bat :app:assembleDebug
.\gradlew.bat :app:testDebugUnitTest
```

APK 输出目录为 `app/build/outputs/apk/debug/`。arm64-v8a 适用于多数较新的 Android 手机和平板，armeabi-v7a 适用于 32 位 ARM 设备，x86_64 适用于对应的模拟器。Debug 包名为 `com.goodnotesx.app.debug`，与正式版的应用数据相互独立。正式包名为 `com.goodnotesx.app`，版本号为 102。覆盖安装已有正式版需要使用与旧版一致的签名。

如需从附带的 C/C++ 源码重编 PDFium 和 Tree-sitter，请安装 NDK 27.0.12077973 和 CMake 3.22.1，然后运行以下命令。

```bash
bash gradlew -PrebuildNative=true :app:assembleDebug
```

## 检查与自动构建

- 执行 `python3 tools/check_project.py` 可离线检查资源、中文格式占位符、封面模板、原生库架构、JNI 名称和 Gradle Wrapper。
- StudyPageTest 覆盖长纸、讨论树、文件往返及公式撤销。WritingBarTest、NotebookSettingsTest 和 InitialViewTest 用例覆盖工具可达性、粗细边界、颜色与设置恢复、排序以及封面定位。
- 工程附带 `.github/workflows/android.yml`。放入启用 Actions 的 GitHub 仓库后，可手动运行 GoodNotesX Android。构建成功后，GoodNotesX-debug 产物中包含各架构的调试 APK。
- 6.2 已执行离线检查和 24 个公式识别用例。构建环境缺少 Android SDK，且无法下载 Gradle 8.13，故尚未编译 APK、运行 JUnit 或在 Android 设备上验收。

## 代码位置

| 功能 | 主要文件，位于 app/src/main/java/com/xnotes 下 |
| --- | --- |
| 文档库、收藏和排序 | ui/Backstage.kt、ui/LibraryHeader.kt、ui/ExplorerTiles.kt、ui/ExplorerLayouts.kt |
| 新建笔记本与封面 | ui/NewNoteScreen.kt、ui/TemplateNames.kt、canvas/CanvasState.kt |
| 文档标签和操作 | ui/TabBar.kt、ui/DocumentActions.kt |
| 书写工具与粗细 | core/tools/WritingBar.kt、ui/Toolbar.kt、ui/WritingControls.kt |
| 墨色和偏好存储 | ui/Editor.kt、canvas/InteractionController.kt、settings/Settings.kt |

原始项目说明见 README.upstream.md。许可证见 LICENSE 和 app/src/main/cpp/THIRD_PARTY。工程使用原有 .xnote 和 .xcanvas 文档格式。
