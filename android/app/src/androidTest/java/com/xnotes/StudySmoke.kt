package com.xnotes

import android.app.Activity
import android.app.Instrumentation
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.os.Bundle
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import com.xnotes.core.geometry.Pt
import com.xnotes.core.tools.Tool
import com.xnotes.ui.Editor
import com.xnotes.modules.*
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit

/** Runs in the installed app, with its actual activity, document store and Android WebView. */
class StudySmoke : Instrumentation() {
    override fun onCreate(arguments: Bundle?) { start() }

    private fun <T> ui(block: () -> T): T {
        val task = FutureTask<T> { block() }
        runOnMainSync(task)
        return task.get()
    }

    private fun waitFor(message: String, condition: () -> Boolean) {
        repeat(140) {
            if (ui(condition)) return
            Thread.sleep(150)
        }
        error(message)
    }

    private fun web(v: View): WebView? {
        if (v is WebView && v.isShown && v.width > 0 && v.height > 0) return v
        if (v is ViewGroup) for (i in 0 until v.childCount) web(v.getChildAt(i))?.let { return it }
        return null
    }

    private fun js(view: WebView, body: String): String {
        val result = java.util.concurrent.CompletableFuture<String>()
        ui { view.evaluateJavascript("(function(){try{" + body + "}catch(e){return e.message}})()") { result.complete(it) } }
        return result.get(6, TimeUnit.SECONDS)
    }

    private fun motion(ed: Editor, action: Int, vararg points: Pt) {
        val time = SystemClock.uptimeMillis()
        val ids = Array(points.size) { i -> MotionEvent.PointerProperties().apply {
            id = i
            toolType = MotionEvent.TOOL_TYPE_FINGER
        } }
        val coords = Array(points.size) { i -> MotionEvent.PointerCoords().apply {
            x = points[i].x.toFloat()
            y = points[i].y.toFloat()
            pressure = 0.5f
            size = .1f
        } }
        val event = MotionEvent.obtain(time - 20, time, action, points.size, ids, coords, 0, 0, 1f, 1f, 0, 0,
            android.view.InputDevice.SOURCE_TOUCHSCREEN, 0)
        ed.view.dispatchTouchEvent(event)
        event.recycle()
    }

    private fun capture(name: String) {
        // The software GPU can take several seconds to compile the first lens.
        // Do not accept the frame from the preceding preference value.
        repeat(24) {
            Thread.sleep(650)
            val bitmap = uiAutomation.takeScreenshot() ?: return@repeat
            try {
                if (name == "gold" || name == "night" || name == "solid") {
                    var warm = 0
                    var dim = 0
                    var total = 0
                    for (y in 0 until bitmap.height / 6 step 6) for (x in 0 until bitmap.width step 6) {
                        val p = bitmap.getPixel(x, y)
                        val r = android.graphics.Color.red(p)
                        val b = android.graphics.Color.blue(p)
                        if (r > b + 15) warm++
                        if (r < 96 && b < 96) dim++
                        total++
                    }
                    val ready = when (name) {
                        "gold" -> warm > total / 60 && dim < total / 3
                        "night" -> dim > total / 2
                        else -> warm > total / 9 && dim < total / 3
                    }
                    if (!ready) return@repeat
                }
                targetContext.openFileOutput(name + ".png", 0).use {
                    bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it)
                }
                return
            } finally { bitmap.recycle() }
        }
        error("No rendered frame for " + name)
    }

    private fun awaitEditorFocus(activity: Activity) {
        repeat(60) {
            if (ui { activity.hasWindowFocus() }) return
            // On a cold AOSP image the launcher can stall while the editor is starting.
            // Only acknowledge Quickstep's own system dialog. An app ANR must fail the test.
            val root = uiAutomation.rootInActiveWindow
            if (root?.packageName?.toString() == "android" &&
                root.findAccessibilityNodeInfosByText("Quickstep").isNotEmpty()) {
                val wait = root.findAccessibilityNodeInfosByViewId("android:id/aerr_wait").firstOrNull()
                    ?: root.findAccessibilityNodeInfosByText("Wait").firstOrNull { it.text?.toString() == "Wait" }
                if (wait?.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK) == true) {
                    android.util.Log.i("StudySmoke", "Waiting for emulator launcher")
                    targetContext.startActivity(Intent(targetContext, EditorActivity::class.java)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
                }
            }
            Thread.sleep(500)
        }
        error("Clipboard requires foreground window")
    }

    override fun onStart() {
        val output = Bundle()
        try {
            val activity = startActivitySync(Intent(targetContext, EditorActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            val pm = targetContext.packageManager
            val entry = requireNotNull(pm.getLaunchIntentForPackage(targetContext.packageName))
            val mark = pm.getActivityIcon(entry)
            val icon = android.graphics.Bitmap.createBitmap(144,144,android.graphics.Bitmap.Config.ARGB_8888)
            mark.setBounds(0,0,144,144)
            mark.draw(android.graphics.Canvas(icon))
            check(listOf(0,143).all { x -> listOf(0,143).all { y -> icon.getPixel(x,y) ushr 24 == 0 } })
            check(icon.getPixel(72,72) ushr 24 > 240)
            targetContext.openFileOutput("launcher.png",0).use { icon.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it) }
            val field = EditorActivity::class.java.getDeclaredField("editor").apply { isAccessible = true }
            waitFor("Editor not initialized") { (field.get(activity) as? Editor)?.browseRoot != null }
            Thread.sleep(3000)
            val ed = ui { field.get(activity) as Editor }
            val root = ui { requireNotNull(ed.browseRoot) }
            ui {
                val body = android.widget.TextView(activity)
                body.setTextIsSelectable(true)
                body.text = "First line of the book.\nSecond line of the book."
                body.measure(View.MeasureSpec.makeMeasureSpec(600, View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(400, View.MeasureSpec.EXACTLY))
                body.layout(0, 0, 600, 400)
                val layer = BookInk(body)
                layer.open("smoke")
                layer.page(0)
                fun pointer(type: Int, action: Int, x: Float): Boolean {
                    val event = MotionEvent.obtain(1L, 2L, action, 1,
                        arrayOf(MotionEvent.PointerProperties().apply { id = 0; toolType = type }),
                        arrayOf(MotionEvent.PointerCoords().apply { this.x = x; y = 17f; pressure = .8f }), 0, 0,
                        1f, 1f, 0, 0, android.view.InputDevice.SOURCE_STYLUS, 0)
                    return try { layer.onTouchEvent(event) } finally { event.recycle() }
                }
                check(!pointer(MotionEvent.TOOL_TYPE_FINGER, 0, 10f))
                check(pointer(MotionEvent.TOOL_TYPE_STYLUS, 0, 10f))
                check(pointer(MotionEvent.TOOL_TYPE_STYLUS, 1, 95f))
                val again = BookInk(body)
                again.open("smoke")
                again.page(100)
                check(!again.undo())
                again.page(0)
                check(again.undo())
            }
            fun open(kind: String) {
                val module = if (kind == "a4") A4Module else PostModule
                val raw = Preset("Smoke-" + kind, module, module.defaults).encode()
                val path = requireNotNull(ed.createFromPreset(root, ed.browseRootDocId(root), "Smoke-" + kind, Preset.decode(raw)))
                ui { ed.tabs.open(path) }
            }
            open("a4")
            waitFor("Missing notebook") { ed.noteOpen && ed.view.isShown && ed.view.width > 0 &&
                ed.state.document.pages.singleOrNull()?.scrollPaper == null && ed.studyDocument == null }
            awaitEditorFocus(activity)
            ui { ed.fitWidth(); repeat(5) { ed.zoomIn() } }
            waitFor("No room to pan") { ed.state.maxScrollX() > 0.0 && ed.state.maxScrollY() > 0.0 }
            ui {
                val page = ed.state.document.pages.single()
                val width = ed.view.width.toDouble()
                val height = ed.view.height.toDouble()
                ed.selectTool(Tool.PEN)
                ed.controller.fingerDraws = true
                motion(ed, 0, Pt(.22*width,.35*height))
                motion(ed, 2, Pt(.65*width,.42*height))
                motion(ed, 1, Pt(.65*width,.42*height))
                check(page.items.isNotEmpty()) { "Ink did not land" }
                val before = page.items.size
                ed.typeAt(ed.state.viewportToContent(Pt(.2*width,.25*height)), false)
                check(ed.controller.isEditingText) { "Missing text editor" }
                targetContext.getSystemService(ClipboardManager::class.java)!!.setPrimaryClip(ClipData.newPlainText("note", "Notebook"))
                ed.pastePlainAtCaret()
                val cm = targetContext.getSystemService(ClipboardManager::class.java)!!
                cm.setPrimaryClip(ClipData.newHtmlText("test","Rich","<b style='font-size:24pt'>Rich</b>"))
                ed.pasteAtCaret()
                ed.controller.commitTextEdit()
                val box = page.items.filterIsInstance<com.xnotes.core.model.TextItem>().last()
                check(box.flow.plainText().contains("NotebookRich"))
                check(box.flow.paragraphs.flatMap { it.runs }.any { it.style.bold && it.style.sizePt==24.0 })
                check(page.items.size > before) { "No text after commit" }
                ed.selectTool(Tool.PEN)
            }
            Thread.sleep(1000)
            ui {
                ed.toggleRuler()
                val ruler = ed.controller.ruler
                val c = ruler.center
                val d = .30 * minOf(ed.view.width, ed.view.height)
                val u = Pt(d,0.0)
                val v = Pt(.80*d,.60*d)
                val z = ed.state.zoom
                val start = c.y - ruler.thicknessPx/2.0 - 6.0
                val page = ed.state.document.pages.first()
                val count = page.items.size
                motion(ed,0,Pt(c.x-d/2,start))
                motion(ed,2,Pt(c.x,start-130.0))
                motion(ed,2,Pt(c.x+d/2,start+35.0))
                motion(ed,1,Pt(c.x+d/2,start+35.0))
                check(page.items.size>count)
                val samples=(page.items.last() as com.xnotes.core.model.Stroke).samples
                check(samples.size>=2 && samples.maxOf { it.y }-samples.minOf { it.y }<0.1) { "Ruler failed to constrain stroke" }
                motion(ed, 0, c + u)
                motion(ed, 261, c + u, c - u)
                motion(ed, 2, c + v, c - v)
                motion(ed, 262, c + v, c - v)
                motion(ed, 1, c + v)
                val angleError = Math.IEEEremainder(ruler.angleRad - kotlin.math.atan2(.6,.8), 2 * Math.PI)
                check(kotlin.math.abs(angleError) < .04 && z == ed.state.zoom) {
                    "Ruler angle " + ruler.angleRad + " zoom " + ed.state.zoom
                }
            }
            capture("notebook")
            ui {
                ed.toggleRuler()
                ed.selectTool(Tool.PAN)
                val start = Pt(ed.view.width * .7, ed.view.height * .6)
                val end = Pt(ed.view.width * .3, ed.view.height * .3)
                motion(ed, 0, start)
                motion(ed, 2, end)
                motion(ed, 1, end)
                check(ed.state.scrollX > 0 && ed.state.scrollY > 0) { "Pan did not move in both axes" }
                ed.state.scrollX = -50000.0
                ed.state.scrollY = -50000.0
                ed.state.clampScroll()
                check(ed.state.scrollX == ed.state.minScrollX() && ed.state.scrollY == ed.state.minScrollY())
            }
            val sample = "### 考试重点\n\n\\- A 正确\n\n| 成分 | 功能 |\n| --- | --- |\n| 红细胞 | 运输 |"
            ui {
                val cm = targetContext.getSystemService(ClipboardManager::class.java)!!
                cm.setPrimaryClip(ClipData.newPlainText("markdown", sample))
                motion(ed, 0, Pt(ed.view.width*.58, ed.view.height*.72))
            }
            waitFor("No long press paste menu for text") { ed.contextMenu != null }
            ui {
                motion(ed, 1, Pt(ed.view.width*.58, ed.view.height*.72))
                val position = requireNotNull(ed.contextMenu).content
                ed.dismissContextMenu()
                val count = ed.state.document.pages.first().items.size
                ed.pasteBodyAt(position)
                val body = ed.state.document.flow.paragraphs
                val layout = requireNotNull(ed.flowText.surface.frame).pages.first()
                val mm = ed.state.document.dpi / 25.4
                check(layout.contentRect.top >= 0.0 && layout.contentRect.right <= 210.1 * mm)
                check(body.any { it.headingLevel == 3 } && body.any { it.table != null })
                check(body.any { it.list != com.xnotes.core.text.ListKind.NONE })
                check(ed.state.document.pages.first().items.size == count)
                ed.selectTool(Tool.PAN)
            }
            capture("notebook")
            val original = ui { ed.preferences }
            val gold = original.copy(uiAppearance = "light", liquidGlass = true, glassIntensity = 38,
                materialAccent = com.xnotes.core.model.Rgba(181, 137, 46))
            ui { ed.applyPreferences(gold); ed.selectTool(Tool.SELECT); ed.state.scrollY = ed.state.minScrollY(); ed.view.requestRender() }
            waitFor("Missing glass") { ed.glassLook.on }
            Thread.sleep(3200)
            capture("gold")
            check(android.os.Build.VERSION.SDK_INT < 33 || com.xnotes.ui.glass.glassShaded) { "AGSL lens did not compile" }
            ui { ed.applyPreferences(gold.copy(uiAppearance = "dark")) }
            Thread.sleep(850)
            capture("night")
            ui { ed.applyPreferences(gold.copy(liquidGlass = false)) }
            waitFor("Glass did not switch off") { !ed.glassLook.on }
            Thread.sleep(850)
            capture("solid")
            ui { ed.applyPreferences(original) }
            open("discussion")
            waitFor("Missing discussion WebView") { web(activity.window.decorView) != null }
            val browser = ui { requireNotNull(web(activity.window.decorView)) }
            Thread.sleep(2400)
            val status = js(browser, """
                const field=document.getElementById('composer');
                if(!field || !field.offsetHeight) return document.body.innerText.slice(0,160);
                function post(text){field.value=text;field.dispatchEvent(new Event('input'));document.getElementById('submit').click()}
                post('How does the ruler work?');
                post('Rotate with two fingers.');
                document.querySelector('#threads [data-act=like]').click();
                document.querySelector('#threads [data-act=reply]').click();
                post('The scale follows the page.');
                document.querySelector('[data-act=newest]').click();
                document.querySelector('#threads [data-act=fold]').click();
                if(document.querySelector('#threads .reply'))return 'fold';
                document.querySelector('#threads [data-act=fold]').click();
                return !!document.querySelector('#threads .reply') && !!document.querySelector('#threads [aria-pressed=true]');
            """)
            capture("discussion")
            check(status == "true") { "Thread interaction: " + status }
            check(ui { ed.state.document.studyData.orEmpty().contains("scale follows") })
            val matrixPath = requireNotNull(ed.createStudyFile(root, ed.browseRootDocId(root), "Smoke-matrix", "matrix"))
            ui { ed.tabs.open(matrixPath) }
            waitFor("Missing native matrix editor") {
                ed.noteOpen && ed.view.isShown && ed.view.width > 0 && ed.state.document.pages.first().matrix != null
            }
            ui {
                val page = ed.state.document.pages.first()
                check(ed.studyDocument == null)
                ed.fitWidth()
                ed.selectTool(Tool.PEN)
                ed.controller.fingerDraws = true
                val width = ed.view.width.toDouble()
                val height = ed.view.height.toDouble()
                val y = minOf(height*.32, width*.45)
                motion(ed, 0, Pt(.2*width, y))
                motion(ed, 2, Pt(.46*width, y+70))
                motion(ed, 1, Pt(.62*width, y+50))
                check(page.items.isNotEmpty()) { "Native ink missing" }
                ed.matrixEdit(page) { it.pin() }
                ed.matrixEdit(page) { it.addLayer() }
                check(page.items.isEmpty() && page.visibleItems.isNotEmpty())
                ed.selectTool(Tool.HIGHLIGHTER)
                motion(ed, 0, Pt(.2*width,y+50))
                motion(ed, 2, Pt(.42*width,y+50))
                motion(ed, 1, Pt(.58*width,y+50))
                check(page.items.isNotEmpty()) { "Native highlighter missing" }
                ed.forkMatrix(page)
                check(page.matrix!!.templates.size == 2 && page.items.isEmpty())
                ed.undo()
                check(page.matrix!!.templates.size == 1 && page.items.isNotEmpty())
                ed.redo()
                ed.matrixEdit(page) { it.addLayer() }
                ed.selectTool(Tool.PEN)
                check(page.matrix!!.template.layers.size == 3)
            }
            capture("matrix")
            targetContext.openFileOutput("android.xnote",0).use { ed.copyFileTo(matrixPath,it) }
            val portable = java.io.File(targetContext.cacheDir,"windows.xnote")
            java.util.zip.ZipOutputStream(portable.outputStream()).use { zip ->
                zip.putNextEntry(java.util.zip.ZipEntry("manifest.json"))
                zip.write("""{"format":"xnote","version":1,"writer":67,"dpi":150,"has_pdf":false,"pages":[{"width":1240,"height":1754,"items":[{"kind":"text","pos":[40,60],"width":410,"point_size":16,"text":"Windows 文字","rgba":[12,12,12,255]}]}]}""".toByteArray())
                zip.closeEntry()
            }
            val incoming = ed.importPortable(root,ed.browseRootDocId(root),android.net.Uri.fromFile(portable))
            portable.delete()
            ui { ed.tabs.open(incoming) }
            waitFor("Portable note did not reopen") {
                ed.noteOpen && ed.state.document.pages.first().let { it.matrix == null && it.items.size == 1 }
            }
            val old = com.xnotes.core.model.Document.blank(1)
            old.studyData = """{"kind":"matrix","page":{"annotations":[{"color":"#142bfb","points":[[3,8],[19,26]]}],"ext":{"matrix":{"active":"t","live":"b","templates":[{"id":"t","title":"Test","active":"b","layers":[{"id":"a","title":"Base","locked":true,"strokes":[{"text":"Old","color":"#111111","x":1,"y":25}]},{"id":"b","title":"New","strokes":[]}]}]}}}}"""
            ui {
                com.xnotes.format.LegacyMatrix.upgrade(old, com.xnotes.platform.AndroidTextMeasurer())
                check(old.studyData == null && old.pages[0].visibleItems.size == 2)
                ed.goHome()
            }
            Thread.sleep(1600)
            capture("library")
            val fake = object : com.xnotes.ui.CloudStore {
                override val cfg = org.json.JSONObject().put("account","offline-test")
                override val root = "/apps/InkNote/test"
                override val times = emptyMap<String,Long>()
                val bytes = mutableMapOf<String,ByteArray>()
                override fun index() = bytes.keys.toSet()
                override fun get(name:String,limit:Long,file:java.io.File?):ByteArray {
                    val b=bytes.getValue(name)
                    check(b.size<=limit)
                    file?.writeBytes(b)
                    return b
                }
                override fun put(name:String,file:java.io.File) { bytes[name]=file.readBytes() }
            }
            val session = com.xnotes.ui.CloudNotes(targetContext,ed,fake)
            kotlinx.coroutines.runBlocking {
                session.sync()
                val versions = session.history()
                check(versions.isNotEmpty())
                session.sync()
                check(session.history().size==versions.size)
                session.restore(versions.first().first)
            }
            awaitEditorFocus(activity)
            ui { ed.keyActions.preferences() }
            Thread.sleep(1300)
            awaitEditorFocus(activity)
            capture("preferences")
            val label = "云同步 · 百度网盘"
            fun findText(root: android.view.accessibility.AccessibilityNodeInfo?, text: String): android.view.accessibility.AccessibilityNodeInfo? {
                if (root == null) return null
                if (root.text?.toString()?.contains(text)==true || root.contentDescription?.toString()?.contains(text)==true) return root
                for (idx in 0 until root.childCount) findText(root.getChild(idx),text)?.let { return it }
                return null
            }
            fun waitLabel(text: String): android.view.accessibility.AccessibilityNodeInfo {
                repeat(60) {
                    val root = uiAutomation.rootInActiveWindow
                    if (root?.packageName?.toString()=="android" && findText(root,"Quickstep")!=null) {
                        findText(root,"Wait")?.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK)
                    } else findText(root,text)?.let { return it }
                    Thread.sleep(350)
                }
                error("Missing $text on Android screen")
            }
            val item = waitLabel(label)
            val area = android.graphics.Rect()
            item.getBoundsInScreen(area)
            val start = SystemClock.uptimeMillis()
            for (a in listOf(MotionEvent.ACTION_DOWN,MotionEvent.ACTION_UP)) {
                val touch = MotionEvent.obtain(start,SystemClock.uptimeMillis(),a,area.exactCenterX(),area.exactCenterY(),0)
                touch.source=android.view.InputDevice.SOURCE_TOUCHSCREEN
                uiAutomation.injectInputEvent(touch,true)
                touch.recycle()
                Thread.sleep(80)
            }
            waitLabel("AppKey")
            capture("cloud")
            output.putString("study", "STUDY_SMOKE_OK")
            finish(Activity.RESULT_OK, output)
        } catch (e: Throwable) {
            android.util.Log.e("StudySmoke", "Failed", e)
            output.putString("study", e.stackTraceToString().take(2500))
            finish(Activity.RESULT_CANCELED, output)
        }
    }
}
