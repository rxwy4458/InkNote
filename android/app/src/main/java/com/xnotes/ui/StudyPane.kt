package com.xnotes.ui

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import android.webkit.JavascriptInterface
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.EditText
import android.widget.ScrollView
import android.widget.FrameLayout
import android.view.View
import android.content.Context
import com.xnotes.core.model.StudyData
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import com.xnotes.core.model.Document
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** One bridge per tab. The page receives no filesystem or network API. */
private class StudyBridge(
    private val owner: Document,
    private val editor: Editor,
    private val saveBackup: (String, String) -> Unit,
) {
    private val main = Handler(Looper.getMainLooper())
    @Volatile var attached = true

    @JavascriptInterface fun load(): String = owner.studyData.orEmpty()

    @JavascriptInterface fun backup(name: String, json: String) {
        if (json.length <= 21 * 1024 * 1024 && name.endsWith(".inknote")) {
            main.post { if (attached) saveBackup(name, json) }
        }
    }

    @JavascriptInterface fun commit(json: String): Boolean {
        if (!attached || json.length > 20 * 1024 * 1024) return false
        if (json.length > 13 * 1024 * 1024 && json.toByteArray().size > 40 * 1024 * 1024) return false
        if (owner.studyData == json) return true
        owner.studyData = json
        main.post { editor.studyChanged(owner) }
        return true
    }
}

private class StudyViewState {
    var pendingBackup: String? = null
    var view: WebView? = null
    var picker: ValueCallback<Array<Uri>>? = null
    fun complete(uris: Array<Uri>?) {
        val receiver = picker
        picker = null
        receiver?.onReceiveValue(uris)
    }
}

@SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
@Composable
internal fun StudyPane(editor: Editor, owner: Document, modifier: Modifier, focus: () -> Unit) {
    val matrix = remember(owner) { owner.studyData.orEmpty().startsWith("{\"kind\":\"matrix\"") }
    val state = remember(owner) { StudyViewState() }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val destination = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        val json = state.pendingBackup
        state.pendingBackup = null
        if (uri != null && json != null) scope.launch {
            val saved = withContext(Dispatchers.IO) {
                runCatching {
                    requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).bufferedWriter().use { it.write(json) }
                }.isSuccess
            }
            Toast.makeText(context, if (saved) "已导出 InkNote 帖子" else "无法保存帖子备份", Toast.LENGTH_SHORT).show()
        }
    }
    val bridge = remember(owner) {
        StudyBridge(owner, editor) { name, json ->
            state.pendingBackup = json
            runCatching { destination.launch(name) }.onFailure {
                state.pendingBackup = null
                Toast.makeText(context, "无法打开保存位置", Toast.LENGTH_SHORT).show()
            }
        }
    }
    val images = rememberLauncherForActivityResult(ActivityResultContracts.GetMultipleContents()) { list ->
        state.complete(if (list.isEmpty()) null else list.toTypedArray())
    }
    AndroidView(
        modifier = modifier.fillMaxSize(),
        factory = { context ->
            val host = FrameLayout(context)
            host.addView(TextView(context).apply {
                text = "正在打开…"
                gravity = android.view.Gravity.CENTER
                setTextColor(0xff214e81.toInt())
            })
            var complete = false
            fun offline() {
                if (!bridge.attached || complete) return
                complete = true
                host.removeAllViews()
                state.view?.apply { removeJavascriptInterface("StudyHost"); stopLoading(); destroy() }
                state.view = null
                if (matrix) host.addView(TextView(context).apply {
                    text = "二维画布无法加载，请检查系统 WebView 后重新打开。"
                    gravity = android.view.Gravity.CENTER
                }) else host.addView(basicDiscussion(context, bridge, focus))
            }
            val web = runCatching { WebView(context) }.getOrNull()
            if (web == null) offline() else web.apply {
                host.addView(this)
                visibility = View.INVISIBLE
                state.view = this
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                settings.blockNetworkLoads = true
                settings.javaScriptCanOpenWindowsAutomatically = false
                settings.javaScriptEnabled = true
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
                    override fun onPageFinished(view: WebView, url: String) {
                        if (!bridge.attached || complete) return
                        view.evaluateJavascript("!!document.querySelector('main #composer,main #ink')") { ready ->
                            if (ready == "true" && bridge.attached && !complete) {
                                view.visibility = View.VISIBLE
                                complete = true
                            } else host.post { offline() }
                        }
                    }
                    override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                        complete = false
                        host.post { offline() }
                        return true
                    }
                }
                webChromeClient = object : WebChromeClient() {
                    override fun onShowFileChooser(
                        webView: WebView,
                        filePathCallback: ValueCallback<Array<Uri>>,
                        fileChooserParams: WebChromeClient.FileChooserParams,
                    ): Boolean {
                        state.complete(null)
                        state.picker = filePathCallback
                        val mime = if (fileChooserParams.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) "image/*" else "*/*"
                        runCatching { images.launch(mime) }.onFailure { state.complete(null) }
                        return true
                    }
                }
                setOnTouchListener { _, event ->
                    if (event.actionMasked == MotionEvent.ACTION_DOWN) focus()
                    false
                }
                addJavascriptInterface(bridge, "StudyHost")
                // Android assets remain available with arbitrary file/network access off.
                loadUrl("file:///android_asset/" + if (matrix) "matrix.html" else "study.html")
                host.postDelayed({ offline() }, 12000)
            }
            host
        },
    )
    DisposableEffect(owner) {
        onDispose {
            bridge.attached = false
            state.complete(null)
            state.view?.apply {
                (parent as? FrameLayout)?.removeView(this)
                removeJavascriptInterface("StudyHost")
                stopLoading()
                destroy()
            }
            state.view = null
        }
    }
}

internal fun studyThumbnail(json: String, side: Int): Bitmap {
    val bitmap = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.scale(side / 300f, side / 300f)
    canvas.drawColor(0xffffffff.toInt())
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    val data = runCatching { org.json.JSONObject(json) }.getOrNull()
    val matrix = data?.optString("kind") == "matrix"
    val board = data?.optString("kind") == "board"
    paint.color = 0xff224f81.toInt()
    canvas.drawRect(0f, 0f, 300f, 50f, paint)
    paint.color = 0xffffffff.toInt()
    paint.textSize = 19f
    canvas.drawText(if (matrix) "二维模板画布" else if (board) "自由笔记" else "讨论帖", 18f, 33f, paint)
    paint.color = 0xff152e49.toInt()
    paint.textSize = 23f
    canvas.drawText(data?.optString("title").orEmpty().take(12), 18f, 89f, paint)
    if (board) {
        paint.color = 0xffc3def8.toInt()
        for (y in 114..294 step 22) canvas.drawLine(0f, y.toFloat(), 300f, y.toFloat(), paint)
        paint.color = 0xffe87373.toInt()
        canvas.drawLine(15f, 50f, 15f, 300f, paint)
    }
    if (matrix) {
        val model = data?.optJSONObject("page")?.optJSONObject("ext")?.optJSONObject("matrix")
        val templates = model?.optJSONArray("templates")
        paint.textSize = 16f
        for (i in 0 until minOf(5, templates?.length() ?: 0)) {
            val template = templates?.optJSONObject(i) ?: continue
            val active = template.optString("id") == model?.optString("active")
            val y = 126f + 36f * i
            paint.color = if (active) 0xffd7eaff.toInt() else 0xfff1f5fb.toInt()
            canvas.drawRoundRect(14f, y - 22, 286f, y + 8, 7f, 7f, paint)
            paint.color = 0xff154678.toInt()
            canvas.drawText(template.optString("title").take(10), 24f, y, paint)
            canvas.drawText((template.optJSONArray("layers")?.length() ?: 0).toString() + " 层", 230f, y, paint)
        }
        return bitmap
    }
    val rows = if (board) data?.optJSONArray("blocks")
        else data?.optJSONArray("pages")?.optJSONObject(0)?.optJSONArray("comments")
    paint.textSize = 15f
    for (i in 0 until minOf(4, rows?.length() ?: 0)) {
        val row = rows?.optJSONObject(i) ?: continue
        val x = if (board || row.isNull("parentId")) 20f else 46f
        val y = 132f + 44f * i
        paint.color = 0xffe9f3fd.toInt()
        if (!board) canvas.drawRoundRect(x - 5, y - 23, 285f, y + 9, 7f, 7f, paint)
        paint.color = 0xff34577d.toInt()
        val body = row.optString(if (board) "text" else "body").substringBefore('\n').ifBlank { "图片" }
        canvas.drawText(body.take(15), x, y, paint)
    }
    return bitmap
}

/** Plain text recovery uses the same draft, post IDs and file as the rich editor. */
private fun basicDiscussion(ctx: Context, bridge: StudyBridge, focus: () -> Unit): View {
    val doc = runCatching { StudyData.open(bridge.load(), null) }.getOrNull()
    if (doc == null || doc.optString("kind") != "discussion") return TextView(ctx).apply {
        text = "无法载入编辑器，请更新 Android System WebView 后重新打开。原文件已保留。"
    }
    val pad = (16 * ctx.resources.displayMetrics.density).toInt()
    val root = LinearLayout(ctx).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(pad, pad, pad, pad)
        setBackgroundColor(0xffffffff.toInt())
    }
    fun label(value: String) = TextView(ctx).apply {
        text = value
        textSize = 15f
        setTextColor(0xff214e81.toInt())
        setPadding(0, pad / 2, 0, pad / 2)
    }
    fun persist() {
        if (!bridge.commit(doc.toString())) Toast.makeText(ctx, "保存失败，文档过大", Toast.LENGTH_LONG).show()
    }
    fun field(key: String) = EditText(ctx).apply {
        setTextColor(0xff152e49.toInt())
        setHintTextColor(0xff657a91.toInt())
        setText(if (key == "title") doc.optString(key) else doc.getJSONObject("draft").optString(key))
        hint = if (key == "title") "帖子标题" else "写下内容…"
        maxLines = if (key == "title") 1 else 6
        onFocusChangeListener = View.OnFocusChangeListener { _, hasFocus -> if (hasFocus) focus() }
        addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = Unit
            override fun afterTextChanged(s: android.text.Editable?) {
                (if (key == "title") doc else doc.getJSONObject("draft")).put(key, s.toString())
                persist()
            }
        })
    }
    root.addView(label("讨论帖 · 基础编辑模式"))
    root.addView(field("title"))
    val list = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
    val scroll = ScrollView(ctx).apply { addView(list) }
    root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
    val target = label("")
    val input = field("text")
    root.addView(target)
    root.addView(input)
    val send = label("")
    root.addView(send)
    fun render() {
        list.removeAllViews()
        val comments = doc.getJSONArray("pages").getJSONObject(0).getJSONArray("comments")
        val draft = doc.getJSONObject("draft")
        target.text = if (draft.isNull("parentId")) "" else "正在回复 · 点此取消"
        send.text = when {
            draft.has("edit") -> "保存修改"
            comments.length() == 0 -> "发表主帖"
            draft.isNull("parentId") -> "发表评论"
            else -> "发布回复"
        }
        for (i in 0 until comments.length()) {
            val item = comments.getJSONObject(i)
            val heading = if (i == 0) "主帖" else if (item.isNull("parentId")) "评论" else "↳ 回复"
            list.addView(label(heading + "  " + item.optString("body").ifBlank { "图片" }))
            list.addView(label("回复").apply {
                setOnClickListener {
                    if (!draft.has("edit")) {
                        draft.put("parentId", item.getString("id"))
                        persist()
                        render()
                        input.requestFocus()
                    }
                }
            })
        }
    }
    target.setOnClickListener { doc.getJSONObject("draft").put("parentId", org.json.JSONObject.NULL); persist(); render() }
    send.setOnClickListener {
        runCatching {
            StudyData.submit(doc, System.currentTimeMillis())
            input.setText(doc.getJSONObject("draft").optString("text"))
            persist()
            render()
            scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
        }.onFailure { Toast.makeText(ctx, it.message, Toast.LENGTH_SHORT).show() }
    }
    render()
    return root
}
