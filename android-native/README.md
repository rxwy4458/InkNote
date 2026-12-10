# 墨页 InkNote Android

墨页 InkNote 的 Android 原生应用。界面沿用 InkNote 0.7.0 的笔记库、编辑器、配色和图标。最低系统版本为 Android 10。

## 使用

- 在笔记库新建普通画布、时间画布、二维模板画布或评论画布。笔记可搜索、收藏、移动到文件夹或废纸篓。
- 在画布上用手指或触控笔书写。编辑器提供荧光笔、橡皮擦、矩形、区域选择、文字、评论、撤销与重做、页码和缩放。
- 导入 PDF 后可翻页、添加书签、书写批注，并导出包含当前可见批注的图片版 PDF。
- 打开笔记，点右上角的更多按钮，选择 **录音与回听**。可以开始录音、结束并保存、回听或导入系统支持的音频文件。音频可暂停和拖动进度。
- 二维模板画布提供模板、图层、锁定底稿、分叉与合并。评论画布支持放置文字评论。

笔迹、文档和音频保存在本机。应用使用 Android Canvas、触控笔压力与历史采样，并分开缓存纸张与笔迹。Freenotes 的专有笔迹引擎未接入，物理平板的书写延迟未测量。AI 助手、学习与素材中心、账号与笔记隐私入口已排除。分屏、EPUB/TXT、语音转写和云同步尚未接入。

## 构建

使用 Android SDK 36、Gradle 8.13 和 JDK 17。在本目录运行 `gradle :app:assembleDebug`，即在 `app/build/outputs/apk/debug/` 生成安装包。有 Android 设备或模拟器时，运行 `gradle :app:connectedDebugAndroidTest` 验证新建与手写保存、PDF 导出、录音及回听。

GitHub Actions 在 `android-native` 分支提供签名校验后的 `InkNote-Android-APK` 构建产物。可选的 `:ui` 模块提供原生笔记库和编辑器控件。

项目采用 InkNote 附带的 MIT 许可。两套随包字体的许可保存在 `licenses/` 中。
