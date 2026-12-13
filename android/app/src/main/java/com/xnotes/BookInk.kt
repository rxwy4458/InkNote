package com.xnotes

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.util.AtomicFile
import android.view.MotionEvent
import android.view.View
import android.widget.TextView
import java.io.File
import java.util.UUID

/** Each stroke travels with its first character when the book is repaginated. */
class BookInk(private val body: TextView) : View(body.context) {
    private data class Mark(val anchor: Int, val xy: ArrayList<Float> = arrayListOf())
    private val marks = mutableListOf<Mark>()
    private val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xff1456bb.toInt()
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private var file: AtomicFile? = null
    private var start = 0
    private var live: Mark? = null
    private var pointer = -1
    var readOnly = false
    private val path = Path()

    fun open(key: String) {
        live = null
        marks.clear()
        val store = AtomicFile(File(context.filesDir, "book-" + UUID.nameUUIDFromBytes(key.toByteArray()) + ".ink"))
        file = store
        if (store.baseFile.exists()) runCatching {
            java.io.DataInputStream(store.openRead().buffered()).use { input ->
                repeat(input.readInt().also { require(it in 0..1000000) }) {
                    val mark = Mark(input.readInt())
                    repeat(input.readInt().also { require(it in 2..2000000 && it % 2 == 0) }) {
                        mark.xy.add(input.readFloat())
                    }
                    marks.add(mark)
                }
            }
        }.onFailure {
            marks.clear()
            file = null
            android.widget.Toast.makeText(context, "无法读取这本书的批注", android.widget.Toast.LENGTH_LONG).show()
        }
        invalidate()
    }

    private fun save() {
        val store = file ?: return
        runCatching {
            val out = store.startWrite()
            try {
                val data = java.io.DataOutputStream(out.buffered())
                data.writeInt(marks.size)
                for (m in marks) {
                    data.writeInt(m.anchor)
                    data.writeInt(m.xy.size)
                    m.xy.forEach { data.writeFloat(it) }
                }
                data.flush()
                store.finishWrite(out)
            } catch (e: Exception) {
                store.failWrite(out)
                throw e
            }
        }.onFailure { android.widget.Toast.makeText(context,"批注保存失败",android.widget.Toast.LENGTH_LONG).show() }
    }

    fun page(offset: Int) {
        start = offset
        live = null
        invalidate()
    }

    private fun visible(m: Mark) = m.anchor - start in body.text.indices

    fun undo(): Boolean {
        val i = marks.indexOfLast(::visible)
        if (i < 0) return false
        marks.removeAt(i)
        save()
        invalidate()
        return true
    }

    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (readOnly) return false
        val layout = body.layout ?: return false
        if (e.actionMasked == MotionEvent.ACTION_DOWN) {
            val type = e.getToolType(0)
            if (file == null || body.text.isEmpty() || type != MotionEvent.TOOL_TYPE_STYLUS) return false
            pointer = e.getPointerId(0)
            val line = layout.getLineForVertical(e.y.toInt() + body.scrollY)
            val pos = layout.getOffsetForHorizontal(line, e.x + body.scrollX)
                .coerceAtMost(layout.getLineEnd(line) - 1).coerceIn(body.text.indices)
            live = Mark(start + pos)
        }
        if (e.actionMasked == MotionEvent.ACTION_CANCEL) {
            live = null
            invalidate()
            return true
        }
        val m = live ?: return true
        val i = e.findPointerIndex(pointer)
        if (i < 0 || !visible(m)) return true
        val at = m.anchor - start
        val x0 = layout.getPrimaryHorizontal(at) - body.scrollX
        val y0 = layout.getLineBaseline(layout.getLineForOffset(at)) - body.scrollY
        fun add(x: Float, y: Float) {
            m.xy.add((x - x0) / body.textSize)
            m.xy.add((y - y0) / body.textSize)
        }
        for (h in 0 until e.historySize) add(e.getHistoricalX(i,h),e.getHistoricalY(i,h))
        add(e.getX(i), e.getY(i))
        if (e.actionMasked == MotionEvent.ACTION_UP ||
            (e.actionMasked == MotionEvent.ACTION_POINTER_UP && i == e.actionIndex)) {
            marks.add(m)
            live = null
            save()
        }
        invalidate()
        return true
    }

    override fun onDraw(canvas: Canvas) {
        val layout = body.layout ?: return
        pen.strokeWidth = body.textSize * .095f
        fun drawMark(m: Mark) {
            if (!visible(m) || m.xy.isEmpty()) return
            val at = m.anchor - start
            val x0 = layout.getPrimaryHorizontal(at) - body.scrollX
            val y0 = layout.getLineBaseline(layout.getLineForOffset(at)) - body.scrollY
            path.rewind()
            for (i in m.xy.indices step 2) {
                val x = x0 + m.xy[i] * body.textSize
                val y = y0 + m.xy[i+1] * body.textSize
                if (i == 0) {
                    path.moveTo(x,y)
                    canvas.drawPoint(x,y,pen)
                } else path.lineTo(x,y)
            }
            canvas.drawPath(path,pen)
        }
        marks.forEach(::drawMark)
        live?.let(::drawMark)
    }
}
