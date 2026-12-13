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
        Thread.sleep(650)
        val bitmap = uiAutomation.takeScreenshot() ?: return
        targetContext.openFileOutput(name + ".png", 0).use { bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
        bitmap.recycle()
    }

    override fun onStart() {
        val output = Bundle()
        try {
            val activity = startActivitySync(Intent(targetContext, EditorActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            val field = EditorActivity::class.java.getDeclaredField("editor").apply { isAccessible = true }
            waitFor("Editor not initialized") { (field.get(activity) as? Editor)?.browseRoot != null }
            Thread.sleep(3000)
            val ed = ui { field.get(activity) as Editor }
            val root = ui { requireNotNull(ed.browseRoot) }
            waitFor("Foreground") { activity.hasWindowFocus() }
            val preset = Preset("Pointer",FreeModule,FreeModule.defaults)
            val path = requireNotNull(ed.createFromPreset(root,ed.browseRootDocId(root),"Pointer",preset))
            ui { ed.tabs.open(path) }
            waitFor("Opening") { ed.noteOpen && ed.view.isShown && ed.view.width > 0 && ed.state.document.pages.firstOrNull()?.scrollPaper?.free == true }
            ui {
                ed.fitWidth()
                ed.selectTool(Tool.TEXT)
                ed.flowText.startSession(com.xnotes.core.text.FlowRange.caret(ed.state.document.flow.endPos()))
                val cm = targetContext.getSystemService(ClipboardManager::class.java)!!
                cm.setPrimaryClip(ClipData.newPlainText("md","### Study notes\n\nAlpha bravo charlie delta\n\n| Group | Test |\n| --- | --- |\n| A | 15 |"))
                ed.pasteAtCaret()
                ed.selectTool(Tool.PAN)
            }
            Thread.sleep(2000)
            capture("board")
            fun at(n: Int): Pt {
                val flow=ed.flowText.surface
                val line=requireNotNull(flow.frame).pages.first().lines.first { flow.flow.paragraphs[it.paraIndex].plainText().contains("Alpha") }
                return ed.state.contentToViewport(ed.state.fromPageSpace(0,Pt(line.xs[n],(line.top+line.bottom)*.5)))
            }
            ui {
                ed.selectTool(Tool.SELECT)
                motion(ed,0,at(1));motion(ed,2,at(4));motion(ed,1,at(4))
                val r=ed.flowText.selection.normalized()
                check(r.end.offset-r.start.offset==3) { "Unexpected selection $r" }
            }
            Thread.sleep(1700)
            capture("matrix")
            ui {
                ed.selectTool(Tool.PAN)
                motion(ed,0,at(8))
            }
            waitFor("Hand hold word") { ed.flowHasSelection }
            ui { motion(ed,1,at(8));check(ed.flowHasSelection) }
            capture("discussion")
            output.putString("study","STUDY_SMOKE_OK")
            finish(Activity.RESULT_OK, output)
        } catch (t: Throwable) {
            android.util.Log.e("StudySmoke","Gesture",t)
            finish(Activity.RESULT_CANCELED,output)
        }
    }
}
