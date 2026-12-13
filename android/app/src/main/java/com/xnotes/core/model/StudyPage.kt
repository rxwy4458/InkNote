package com.xnotes.core.model

import com.xnotes.core.geometry.Pt
import com.xnotes.core.geometry.Rect
import com.xnotes.core.pal.FontFace
import com.xnotes.core.pal.FontSpec
import com.xnotes.core.pal.Pen
import com.xnotes.core.pal.Renderer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import kotlin.math.ceil
import kotlin.math.max

/** A continuous sheet lives in the normal page coordinate system. Free sheets grow to the right and down from a stable origin. */
data class ScrollPaper(
    val started: Long = System.currentTimeMillis(),
    val spacingMm: Int = 8,
    val margin: Boolean = true,
    val stamp: Boolean = true,
    val extend: Boolean = true,
    val free: Boolean = false,
    val pattern: PagePattern = PagePattern.LINES,
    val ink: Rgba = Rgba(184, 221, 251),
    val paper: Rgba? = null,
) {
    fun nextSize(width: Double, height: Double, visible: Rect, dpi: Int): Pair<Double, Double>? {
        if (!extend || visible.w <= 0 || visible.h <= 0) return null
        if (!free) return if (needsMore(width, height, visible))
            width to (height + max(width * 1.414, PageSize.mmToPx(210.0, dpi))) else null
        // Reserve writing room before either edge comes into view. Never size one
        // axis from the other: a long horizontal note must not get taller too.
        val unit = PageSize.mmToPx(210.0, dpi)
        fun grow(current: Double, far: Double, span: Double): Double =
            if (far + span * .25 < current) current else far + max(unit, span)
        val w = grow(width, visible.right, visible.w)
        val h = grow(height, visible.bottom, visible.h)
        return if (w > width || h > height) w to h else null
    }

    fun needsMore(width: Double, height: Double, visible: Rect): Boolean =
        extend && visible.top > 0.0 && visible.bottom >= height - width * 0.32

    fun paint(r: Renderer, page: Page, dpi: Int, region: Rect, minLine: Double) {
        val mm = dpi / 25.4
        val w = page.width
        val h = page.height
        val top = max(0.0, region.top)
        val bottom = minOf(h, region.bottom)
        if (bottom <= top) return
        val weight = max(minLine, 0.18 * mm)
        val gutter = 17 * mm
        val first = if (stamp) 36 * mm else 10 * mm
        if (spacingMm > 0 && pattern != PagePattern.NONE) {
            val left = max(0.0, region.left)
            val right = minOf(w, region.right)
            val stride = spacingMm * mm
            // At overview scales, decimate dots/lines on their original lattice.
            var step = stride
            while (step < minLine * 5 && step.isFinite()) step *= 2
            val pen = Pen(ink, width = weight, cosmetic = false)
            val x0 = ceil(left / step) * step
            var y = first + max(0.0, ceil((top - first) / step)) * step
            if (pattern == PagePattern.GRID) {
                var x = x0
                while (x <= right && bottom >= first) {
                    r.strokePolyline(listOf(Pt(x, max(top, first)), Pt(x, bottom)), pen)
                    x += step
                }
            }
            while (y <= bottom) {
                if (pattern == PagePattern.DOTS) {
                    var x = x0
                    while (x <= right) {
                        r.fillCircle(Pt(x, y), max(weight, .32 * mm), ink)
                        x += step
                    }
                } else r.strokePolyline(listOf(Pt(left, y), Pt(right, y)), pen)
                y += step
            }
        }
        if (margin) {
            r.strokePolyline(listOf(Pt(gutter, top), Pt(gutter, bottom)),
                Pen(Rgba(236, 116, 119), width = weight, cosmetic = false))
        }
        if (stamp && top < first) {
            val x = if (margin) gutter + 2 * mm else 10 * mm
            val grey = if ((paper?.luminance() ?: 1.0) < .45) Rgba(208, 223, 240) else Rgba(96, 115, 139)
            val end = minOf(w - mm, x + 98 * mm)
            r.strokePolyline(listOf(Pt(x, 18 * mm), Pt(end, 18 * mm)),
                Pen(grey, width = weight, cosmetic = false))
            val time = SimpleDateFormat("yyyy年M月d日  EEEE      HH:mm", Locale.SIMPLIFIED_CHINESE).format(Date(started))
            r.drawTextRun(time, x, 25 * mm, FontSpec(10.0, FontFace.SANS), grey)
        }
    }
}

/** Append-only order keeps parents ahead of their children. A page owns its own IDs. */
data class PagePost(
    val body: String,
    val parent: String? = null,
    val id: String = UUID.randomUUID().toString(),
    val created: Long = System.currentTimeMillis(),
    val resolved: Boolean = false,
    val pinned: Boolean = false,
)

object PageDiscussion {
    data class Row(val post: PagePost, val depth: Int)

    fun remove(posts: List<PagePost>, id: String): List<PagePost> {
        val removed = mutableSetOf(id)
        return posts.filterNot { p ->
            if (p.parent != null && p.parent in removed) removed.add(p.id)
            p.id in removed
        }
    }

    /** Iterative traversal also handles long reply chains. A search keeps the surrounding thread. */
    fun rows(posts: List<PagePost>, query: String, openOnly: Boolean, folded: Set<String> = emptySet()): List<Row> {
        val children = posts.groupBy { it.parent }
        val out = mutableListOf<Row>()
        val pending = ArrayDeque<Row>()
        val seen = HashSet<String>()
        for (root in children[null].orEmpty().sortedByDescending { it.pinned }) {
            if (openOnly && root.resolved) continue
            val thread = mutableListOf<Row>()
            pending.addLast(Row(root, 0))
            while (pending.isNotEmpty()) {
                val row = pending.removeLast()
                if (!seen.add(row.post.id)) continue
                thread.add(row)
                if (row.post.id in folded) continue
                for (child in children[row.post.id].orEmpty().asReversed()) pending.addLast(Row(child, row.depth + 1))
            }
            if (query.isBlank() || thread.any { it.post.body.contains(query.trim(), ignoreCase = true) }) out.addAll(thread)
        }
        return out
    }
}
