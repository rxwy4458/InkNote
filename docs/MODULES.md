# 页面模板开发交接

## 先选扩展方式

只想换纸色、线条或起草提纲时，复制 [示例](templates) 改名和设置，直接通过模板库导入。每次新建分配新对象和新标识。文件只携带预设，不携带笔迹、评论、图片、文档标识、绝对路径或程序。分享前查看自己填写的提纲。

## 两端共用的 v1 文件

UTF-8 JSON，至多 65536 字节。根字段严格为 format（inknote.template）、version（数字 1）、module、name（去掉首尾空白后 1–64 个 UTF-16 单元，无控制符）和 settings。字段必须齐全。未知模块、版本、越界和混用字段均拒绝。格式变更使用新版本号，保留 v1 读取器，迁移副本后再保存。

| module | settings | 约束 |
| --- | --- | --- |
| a4 | pattern、spacingMm、paper、ink | 有界 A4，移植基础纸纹 |
| free | 上述四项及 margin、stamp | 左上为原点，向右下延伸，开关控制红线与新建日期 |
| infinite | 上述四项及 margin | 双向连续平面，红线固定在世界坐标 |
| discussion | order、starter | top 或 newest，提纲最多 8000 个 UTF-16 单元 |

pattern 取 none、lines、grid、dots。spacingMm 为 3–32 整数。paper 和 ink 为 #AARRGGBB，纸色 alpha 固定 FF。开关为布尔值。日历、封面、康奈尔分栏、图片底纸和 PDF 继续使用有限页自己的编辑入口，v1 不转换这些布局。

## 1.0 批量交换

在偏好设置 → 模板管理中选取一个或多个文件，勾选后再导入。单选导出 .gnxt，多选导出 .gnxtpack。包是 UTF-8 JSON，格式为 {"format":"inknote.templates","version":1,"templates":[…]}，每项是完整的单模板对象。上限 100 项、4 MiB。两端先校验整个包再写入。新建菜单只提供内容类型。

## Android 扩展

工作目录为 android/。

从 app/src/main/java/com/xnotes/modules/PostModule.kt 复制最接近的模块，实现 TemplateModule，声明 id、标题、每次新建的 defaults、严格 validate 和 create。用 data.only 限制键，构造 Created.Note 或 Created.Plane，使用传入时间。把对象加进 TemplateKit.kt 的 registered。默认显示新模块配置，交互控件写成独立 Composable，从 ui/TemplateCenter.kt 分派。页面样式修改要进入编辑器已有的保存与刷新流程。新增持久字段时同时验证 format 下的编解码器和旧文档。

运行 ./gradlew :app:testDebugUnitTest :app:assembleDebug :app:assembleDebugAndroidTest。扩充 TemplateKitTest 和 StudySmoke，验证切换样式、平移缩放、保存重开及草稿为空的边界情形。

## Windows 扩展

从 app/template-kit.mjs 的模块注册示例开始。模块负责默认值、字段校验和创建参数。用 windows/template-center.mjs 接入选项。新增交互逻辑遵守现有 plugin-host 的插件生命周期，挂载与释放资源成对。只在两端都具备相同语义时声明可互通。运行 npm run check、npm test、npm run dist:win。

## 1.1.1 编辑器约定

Android 二维画布由 `core/model/MatrixGrid.kt` 保存模板和图层。当前层在 `Page.items` 上编辑。切换前用 `snapshot` 保存现场，通过 `Editor.matrixEdit` 记录撤销。合成、缩略图与 PDF 导出读取 `visibleItems`。套索和橡皮只操作当前层。图层入口在 `ui/MatrixRail.kt`，复用主编辑器的工具和触控逻辑。

`DocumentCodec` 将图层写入 `matrix_v1`。`format/LegacyMatrix.kt` 读取 1.1.0 的网页画布数据，转换成功后才移除旧字段。需要保留旧版读取路径。测试包括 MatrixNoteTest、StudySmoke 中的旧笔记转换、书写、常驻、切换和撤销。插件安装文件继续沿用 1.1.0 格式。

Windows 笔尖及设置由 `windows/writing.mjs` 管理，绘制经 `windows/core.mjs`，直尺用 `windows/ruler.mjs`。有限纸的背景统一从 `windows/paper.mjs` 绘制。更改模块地址时同步检查 `desktop/main.cjs` 和 `scripts/serve.mjs` 的映射。普通加页、末页上拉和正文续页共用 `samePaper`，只继承纸面设置。正文按页保存在富文本对象中，结束编辑时向后分页。保留其他页的手写和独立文本框。运行 `python scripts/test-templates.py` 检查笔栏、旋转、翻页、正文、撤销和 PDF。

## 提交验收

在一端导出，在另一端导入后再导出，比较解析后的字段。分别修改两个实例并重开，检查原预设完整。给无限平面加入 pageSize、给讨论加入 pattern，二者都应被拒绝。打开旧资料，检查相同内容仍可编辑。附上测试命令、平台、构建编号和兼容说明。
