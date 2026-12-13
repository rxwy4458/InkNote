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
            toolType = if(ed.controller.tool==Tool.PAN) MotionEvent.TOOL_TYPE_STYLUS else MotionEvent.TOOL_TYPE_FINGER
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
            val file=java.io.File(targetContext.cacheDir,"Selection.pdf")
            val pdf=android.graphics.pdf.PdfDocument()
            try {
                val p=pdf.startPage(android.graphics.pdf.PdfDocument.PageInfo.Builder(600,800,1).create())
                val ink=android.graphics.Paint().apply { textSize=32f }
                p.canvas.drawText("Reading selection test",80f,180f,ink)
                pdf.finishPage(p)
                file.outputStream().use { pdf.writeTo(it) }
            } finally { pdf.close() }
            val path=requireNotNull(ed.createPdfNoteFile(root, ed.browseRootDocId(root),"Selecting",file))
            ui { ed.tabs.open(path) }
            waitFor("Missing PDF") { ed.hasPdf && ed.noteOpen && ed.view.width>0 && ed.state.document.pages.first().pdfPage!=null }
            ui { ed.fitWidth(); ed.selectTool(Tool.PEN); ed.controller.fingerDraws=true }
            Thread.sleep(1700)
            val pos=ui {
                val q=ed.state.document.pages.first()
                ed.state.contentToViewport(ed.state.fromPageSpace(0,Pt(q.width*132/600,q.height*171/800)))
            }
            ui { motion(ed,MotionEvent.ACTION_DOWN,pos) }
            Thread.sleep(950)
            ui { motion(ed,MotionEvent.ACTION_UP,pos) }
            capture("board")
            waitFor("Long press did not select PDF text at "+pos) { ed.pdfText.selection!=null }
            ui { ed.copyPdfText() }
            val cm=targetContext.getSystemService(ClipboardManager::class.java)!!
            waitFor("Expected Reading, copied "+ui { cm.primaryClip?.getItemAt(0)?.text }) { cm.primaryClip?.getItemAt(0)?.text?.contains("Reading")==true }
            ui {
                ed.selectTool(Tool.PAN)
                val before=ed.state.document.pages.first().items.size
                motion(ed,0,pos)
                motion(ed,2,pos+Pt(80.0,22.0))
                motion(ed,1,pos+Pt(130.0,41.0))
                check(ed.state.document.pages.first().items.size>before) { "Missing stylus ink in pan" }
            }
            capture("matrix")
            val book=java.io.File(targetContext.filesDir,"reader.txt").apply { writeText("Android reader selection text. ".repeat(250)) }
            targetContext.getSharedPreferences("reader",0).edit().putString("last",android.net.Uri.fromFile(book).toString()).commit()
            val reader=startActivitySync(Intent(targetContext,BookReader::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            fun find(v:View):android.widget.TextView? {
                if(v is android.widget.TextView && v.isTextSelectable && v.text.startsWith("Android"))return v
                if(v is ViewGroup)for(j in 0 until v.childCount)find(v.getChildAt(j))?.let { return it }
                return null
            }
            waitFor("Missing selectable book") { find(reader.window.decorView)!=null }
            Thread.sleep(3000)
            ui {
                val t=find(reader.window.decorView)!!
                val at=IntArray(2)
                t.getLocationInWindow(at)
                for ((a,dx) in listOf(0 to 0, 2 to 96, 1 to 180)){
                    val event=MotionEvent.obtain(1L,2L,a,1,arrayOf(MotionEvent.PointerProperties().apply { id=0;toolType=MotionEvent.TOOL_TYPE_STYLUS }),
                        arrayOf(MotionEvent.PointerCoords().apply {x=at[0]+20f+dx; y=at[1]+53f; pressure=.6f}),0,0,1f,1f,0,0,android.view.InputDevice.SOURCE_STYLUS,0)
                    reader.dispatchTouchEvent(event);event.recycle()
                }
            }
            capture("library")
            ui { check(((find(reader.window.decorView)!!.parent as ViewGroup).getChildAt(1) as BookInk).undo()) }
            output.putString("study", "STUDY_SMOKE_OK")
            finish(Activity.RESULT_OK, output)
        } catch (e: Throwable) {
            android.util.Log.e("StudySmoke", "Failed", e)
            output.putString("study", e.stackTraceToString().take(2500))
            finish(Activity.RESULT_CANCELED, output)
        }
    }
}
