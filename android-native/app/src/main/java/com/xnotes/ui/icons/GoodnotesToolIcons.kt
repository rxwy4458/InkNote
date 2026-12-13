package com.xnotes.ui.icons

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.lerp
import com.xnotes.core.tools.Tool

/**
 * Handcrafted Goodnotes 6–style illustrated stationery icons for the editor toolbar.
 * Stroke tools reflect the active [inkColor] directly on their pen nib / collar / marker tip,
 * while Eraser, Lasso, Tape, Shapes, Insert Space, and Text Box render crisp multi-tone silhouettes.
 */
internal fun hasGoodnotesToolArt(tool: Tool): Boolean = when (tool) {
    Tool.PEN,
    Tool.SPEED,
    Tool.TAPER,
    Tool.CALLIGRAPHY,
    Tool.DASHED,
    Tool.HIGHLIGHTER,
    Tool.ERASER,
    Tool.LASSO,
    Tool.SHAPE,
    Tool.TAPE,
    Tool.INSERT_SPACE,
    Tool.TEXT_BOX,
    -> true
    else -> false
}

@Composable
internal fun GoodnotesToolIcon(
    tool: Tool,
    inkColor: Color,
    isDark: Boolean,
    active: Boolean,
    accent: Color,
    bodyColor: Color,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier) {
        val strokeW = (size.minDimension * 0.068f).coerceAtLeast(1.3f)
        val barrelStroke = if (active) {
            if (isDark) Color(0xFFF3F5FA) else Color(0xFF1F2430)
        } else {
            bodyColor
        }
        val barrelFill = if (isDark) Color(0xFF2D3240) else Color(0xFFF5F7FB)
        when (tool) {
            Tool.PEN -> drawBallPen(inkColor, barrelStroke, barrelFill, strokeW)
            Tool.SPEED -> drawFountainPen(inkColor, barrelStroke, barrelFill, strokeW)
            Tool.TAPER -> drawBrushPen(inkColor, barrelStroke, barrelFill, strokeW)
            Tool.CALLIGRAPHY -> drawCalligraphyPen(inkColor, barrelStroke, barrelFill, strokeW)
            Tool.DASHED -> drawDashedPen(inkColor, barrelStroke, barrelFill, strokeW)
            Tool.HIGHLIGHTER -> drawHighlighter(inkColor, barrelStroke, barrelFill, isDark, strokeW)
            Tool.ERASER -> drawPinkEraser(barrelStroke, isDark, strokeW)
            Tool.LASSO -> drawLasso(if (active) accent else barrelStroke, strokeW)
            Tool.SHAPE -> drawShapes(if (active) accent else barrelStroke, strokeW)
            Tool.TAPE -> drawStudyTape(accent, barrelStroke, isDark, strokeW)
            Tool.INSERT_SPACE -> drawInsertSpace(if (active) accent else barrelStroke, strokeW)
            Tool.TEXT_BOX -> drawTextBox(if (active) accent else barrelStroke, strokeW)
            else -> Unit
        }
    }
}

/** Classic angled ballpoint pen with metallic collar and live ink-colored tip. */
private fun DrawScope.drawBallPen(ink: Color, line: Color, fill: Color, sw: Float) {
    val w = size.width
    val h = size.height
    rotate(degrees = 32f, pivot = Offset(w * 0.5f, h * 0.5f)) {
        val cx = w * 0.50f
        val bw = w * 0.25f
        val left = cx - bw / 2f
        val right = cx + bw / 2f
        val bodyTop = h * 0.08f
        val coneTop = h * 0.62f
        val tipY = h * 0.90f

        // Upper barrel body
        val barrel = Path().apply {
            moveTo(left, bodyTop + bw * 0.35f)
            quadraticTo(left, bodyTop, cx, bodyTop)
            quadraticTo(right, bodyTop, right, bodyTop + bw * 0.35f)
            lineTo(right, coneTop)
            lineTo(left, coneTop)
            close()
        }
        drawPath(barrel, color = fill)
        drawPath(barrel, color = line, style = Stroke(sw, join = StrokeJoin.Round))

        // Live active ink color grip band
        drawRect(
            color = ink,
            topLeft = Offset(left + sw * 0.35f, h * 0.44f),
            size = Size(bw - sw * 0.7f, h * 0.16f),
        )
        drawLine(line, Offset(left, h * 0.44f), Offset(right, h * 0.44f), sw * 0.8f)

        // Tapered cone + ink tip
        val cone = Path().apply {
            moveTo(left, coneTop)
            lineTo(right, coneTop)
            lineTo(cx, tipY)
            close()
        }
        drawPath(cone, color = lerp(ink, Color.White, 0.35f))
        drawPath(cone, color = line, style = Stroke(sw, join = StrokeJoin.Round))

        // Vivid ink point at the very tip
        drawCircle(color = ink, radius = sw * 1.15f, center = Offset(cx, tipY - sw * 0.5f))
    }
}

/** Classic Goodnotes fountain pen nib with ink slit, breather hole, and live ink color band. */
private fun DrawScope.drawFountainPen(ink: Color, line: Color, fill: Color, sw: Float) {
    val w = size.width
    val h = size.height
    rotate(degrees = 32f, pivot = Offset(w * 0.5f, h * 0.5f)) {
        val cx = w * 0.50f
        val bw = w * 0.24f
        val left = cx - bw / 2f
        val right = cx + bw / 2f

        // Barrel + ink band
        drawRoundRect(
            color = fill,
            topLeft = Offset(left, h * 0.06f),
            size = Size(bw, h * 0.36f),
            cornerRadius = CornerRadius(bw * 0.4f, bw * 0.4f),
        )
        drawRoundRect(
            color = line,
            topLeft = Offset(left, h * 0.06f),
            size = Size(bw, h * 0.36f),
            cornerRadius = CornerRadius(bw * 0.4f, bw * 0.4f),
            style = Stroke(sw),
        )
        drawRect(
            color = ink,
            topLeft = Offset(left + sw * 0.3f, h * 0.31f),
            size = Size(bw - sw * 0.6f, h * 0.11f),
        )

        // Classic diamond fountain nib
        val nib = Path().apply {
            moveTo(left + bw * 0.08f, h * 0.43f)
            lineTo(right - bw * 0.08f, h * 0.43f)
            lineTo(cx + bw * 0.72f, h * 0.65f)
            lineTo(cx, h * 0.92f)
            lineTo(cx - bw * 0.72f, h * 0.65f)
            close()
        }
        drawPath(nib, color = lerp(fill, ink, 0.22f))
        drawPath(nib, color = line, style = Stroke(sw, join = StrokeJoin.Round))

        // Center slit & breather hole in active ink color
        drawLine(
            color = ink,
            start = Offset(cx, h * 0.63f),
            end = Offset(cx, h * 0.89f),
            strokeWidth = sw * 0.9f,
            cap = StrokeCap.Round,
        )
        drawCircle(color = ink, radius = sw * 1.05f, center = Offset(cx, h * 0.62f))
    }
}

/** Tapered soft brush pen (秀丽笔) with curved organic bristles tinted in active ink color. */
private fun DrawScope.drawBrushPen(ink: Color, line: Color, fill: Color, sw: Float) {
    val w = size.width
    val h = size.height
    rotate(degrees = 32f, pivot = Offset(w * 0.5f, h * 0.5f)) {
        val cx = w * 0.50f
        val bw = w * 0.23f
        val left = cx - bw / 2f
        val right = cx + bw / 2f

        // Sleek tapered handle
        val handle = Path().apply {
            moveTo(left + bw * 0.12f, h * 0.07f)
            lineTo(right - bw * 0.12f, h * 0.07f)
            lineTo(right, h * 0.54f)
            lineTo(left, h * 0.54f)
            close()
        }
        drawPath(handle, color = fill)
        drawPath(handle, color = line, style = Stroke(sw, join = StrokeJoin.Round))

        // Metallic ferrule
        drawRect(
            color = lerp(line, fill, 0.55f),
            topLeft = Offset(left, h * 0.47f),
            size = Size(bw, h * 0.08f),
        )
        drawLine(line, Offset(left, h * 0.47f), Offset(right, h * 0.47f), sw * 0.8f)

        // Organic curved brush bristles in vivid ink color
        val bristle = Path().apply {
            moveTo(left + bw * 0.06f, h * 0.55f)
            cubicTo(
                left - bw * 0.18f, h * 0.72f,
                cx - bw * 0.12f, h * 0.84f,
                cx - bw * 0.18f, h * 0.93f,
            )
            cubicTo(
                cx + bw * 0.38f, h * 0.85f,
                right + bw * 0.18f, h * 0.70f,
                right - bw * 0.06f, h * 0.55f,
            )
            close()
        }
        drawPath(bristle, color = ink)
        drawPath(bristle, color = line, style = Stroke(sw * 0.85f, join = StrokeJoin.Round))
    }
}

/** Broad flat-nib calligraphy pen with beveled italic chisel tip in active ink color. */
private fun DrawScope.drawCalligraphyPen(ink: Color, line: Color, fill: Color, sw: Float) {
    val w = size.width
    val h = size.height
    rotate(degrees = 32f, pivot = Offset(w * 0.5f, h * 0.5f)) {
        val cx = w * 0.50f
        val bw = w * 0.28f
        val left = cx - bw / 2f
        val right = cx + bw / 2f

        drawRoundRect(
            color = fill,
            topLeft = Offset(left, h * 0.08f),
            size = Size(bw, h * 0.48f),
            cornerRadius = CornerRadius(bw * 0.25f, bw * 0.25f),
        )
        drawRoundRect(
            color = line,
            topLeft = Offset(left, h * 0.08f),
            size = Size(bw, h * 0.48f),
            cornerRadius = CornerRadius(bw * 0.25f, bw * 0.25f),
            style = Stroke(sw),
        )

        // Broad italic chisel tip
        val chisel = Path().apply {
            moveTo(left + bw * 0.10f, h * 0.56f)
            lineTo(right - bw * 0.10f, h * 0.56f)
            lineTo(right + bw * 0.04f, h * 0.80f)
            lineTo(left - bw * 0.04f, h * 0.90f)
            close()
        }
        drawPath(chisel, color = ink)
        drawPath(chisel, color = line, style = Stroke(sw * 0.9f, join = StrokeJoin.Round))
    }
}

/** Technical pen nib paired with a dashed stroke trail in live ink color. */
private fun DrawScope.drawDashedPen(ink: Color, line: Color, fill: Color, sw: Float) {
    val w = size.width
    val h = size.height
    // Subtle dashed ink arc at bottom-left
    val trail = Path().apply {
        moveTo(w * 0.12f, h * 0.84f)
        quadraticTo(w * 0.30f, h * 0.68f, w * 0.48f, h * 0.78f)
    }
    drawPath(
        trail,
        color = ink,
        style = Stroke(
            width = sw * 1.15f,
            cap = StrokeCap.Round,
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(sw * 2.2f, sw * 2.1f), 0f),
        ),
    )
    // Compact tilted pen nib at upper-right
    rotate(degrees = 34f, pivot = Offset(w * 0.62f, h * 0.42f)) {
        val cx = w * 0.62f
        val bw = w * 0.22f
        val left = cx - bw / 2f
        val right = cx + bw / 2f
        drawRoundRect(
            color = fill,
            topLeft = Offset(left, h * 0.08f),
            size = Size(bw, h * 0.40f),
            cornerRadius = CornerRadius(bw * 0.35f, bw * 0.35f),
        )
        drawRoundRect(
            color = line,
            topLeft = Offset(left, h * 0.08f),
            size = Size(bw, h * 0.40f),
            cornerRadius = CornerRadius(bw * 0.35f, bw * 0.35f),
            style = Stroke(sw * 0.9f),
        )
        val tip = Path().apply {
            moveTo(left, h * 0.48f)
            lineTo(right, h * 0.48f)
            lineTo(cx, h * 0.72f)
            close()
        }
        drawPath(tip, color = ink)
        drawPath(tip, color = line, style = Stroke(sw * 0.85f, join = StrokeJoin.Round))
    }
}

/** Iconic Goodnotes 6 wide barrel chisel highlighter with luminous translucent marker tip. */
private fun DrawScope.drawHighlighter(ink: Color, line: Color, fill: Color, isDark: Boolean, sw: Float) {
    val w = size.width
    val h = size.height
    // Keep highlighter tip bright & legible even if user's pen swatch is jet black/white
    val lum = 0.299f * ink.red + 0.587f * ink.green + 0.114f * ink.blue
    val sat = maxOf(ink.red, ink.green, ink.blue) - minOf(ink.red, ink.green, ink.blue)
    val tipColor = if (sat < 0.15f && (lum < 0.25f || lum > 0.85f)) {
        if (isDark) Color(0xFFFFE04B) else Color(0xFFFFD426)
    } else {
        lerp(ink, Color.White, 0.12f)
    }

    rotate(degrees = 32f, pivot = Offset(w * 0.5f, h * 0.5f)) {
        val cx = w * 0.50f
        val bw = w * 0.33f
        val left = cx - bw / 2f
        val right = cx + bw / 2f

        // Wide highlighter body
        drawRoundRect(
            color = fill,
            topLeft = Offset(left, h * 0.08f),
            size = Size(bw, h * 0.46f),
            cornerRadius = CornerRadius(bw * 0.22f, bw * 0.22f),
        )
        // Bright colored collar strip
        drawRect(
            color = tipColor.copy(alpha = 0.85f),
            topLeft = Offset(left + sw * 0.35f, h * 0.37f),
            size = Size(bw - sw * 0.7f, h * 0.15f),
        )
        drawRoundRect(
            color = line,
            topLeft = Offset(left, h * 0.08f),
            size = Size(bw, h * 0.46f),
            cornerRadius = CornerRadius(bw * 0.22f, bw * 0.22f),
            style = Stroke(sw),
        )

        // Tapered neck
        val neck = Path().apply {
            moveTo(left + bw * 0.10f, h * 0.54f)
            lineTo(right - bw * 0.10f, h * 0.54f)
            lineTo(right - bw * 0.18f, h * 0.69f)
            lineTo(left + bw * 0.18f, h * 0.69f)
            close()
        }
        drawPath(neck, color = fill)
        drawPath(neck, color = line, style = Stroke(sw * 0.9f, join = StrokeJoin.Round))

        // Angled translucent felt chisel tip
        val felt = Path().apply {
            moveTo(left + bw * 0.22f, h * 0.69f)
            lineTo(right - bw * 0.22f, h * 0.69f)
            lineTo(right - bw * 0.22f, h * 0.83f)
            lineTo(left + bw * 0.22f, h * 0.92f)
            close()
        }
        drawPath(felt, color = tipColor)
        drawPath(felt, color = line, style = Stroke(sw * 0.85f, join = StrokeJoin.Round))
    }
}

/** Iconic Goodnotes 6 tilted two-tone coral-pink & white block eraser with crisp sleeve. */
private fun DrawScope.drawPinkEraser(line: Color, isDark: Boolean, sw: Float) {
    val w = size.width
    val h = size.height
    val pink = Color(0xFFFF85A1)
    val sleeve = if (isDark) Color(0xFF4B6B9B) else Color(0xFFE6EEF9)
    val whiteRub = Color(0xFFFFFFFF)

    rotate(degrees = -34f, pivot = Offset(w * 0.5f, h * 0.5f)) {
        val ew = w * 0.68f
        val eh = h * 0.40f
        val left = (w - ew) / 2f
        val top = (h - eh) / 2f
        val cr = CornerRadius(eh * 0.24f, eh * 0.24f)

        // Full white rubber base
        drawRoundRect(
            color = whiteRub,
            topLeft = Offset(left, top),
            size = Size(ew, eh),
            cornerRadius = cr,
        )
        // Coral-pink upper/left eraser half
        drawRoundRect(
            color = pink,
            topLeft = Offset(left, top),
            size = Size(ew * 0.52f, eh),
            cornerRadius = cr,
        )
        // Center paper sleeve band
        drawRect(
            color = sleeve,
            topLeft = Offset(left + ew * 0.38f, top + sw * 0.3f),
            size = Size(ew * 0.24f, eh - sw * 0.6f),
        )
        drawLine(line, Offset(left + ew * 0.38f, top), Offset(left + ew * 0.38f, top + eh), sw * 0.8f)
        drawLine(line, Offset(left + ew * 0.62f, top), Offset(left + ew * 0.62f, top + eh), sw * 0.8f)

        // Crisp outer contour
        drawRoundRect(
            color = line,
            topLeft = Offset(left, top),
            size = Size(ew, eh),
            cornerRadius = cr,
            style = Stroke(sw, join = StrokeJoin.Round),
        )
    }
    // Subtle baseline sweep under eraser
    drawLine(
        color = line.copy(alpha = 0.55f),
        start = Offset(w * 0.22f, h * 0.85f),
        end = Offset(w * 0.78f, h * 0.85f),
        strokeWidth = sw * 0.85f,
        cap = StrokeCap.Round,
    )
}

/** Goodnotes 6 dashed organic lasso loop with selection knot. */
private fun DrawScope.drawLasso(color: Color, sw: Float) {
    val w = size.width
    val h = size.height
    val loop = Path().apply {
        moveTo(w * 0.26f, h * 0.66f)
        cubicTo(w * 0.08f, h * 0.48f, w * 0.16f, h * 0.16f, w * 0.52f, h * 0.16f)
        cubicTo(w * 0.84f, h * 0.16f, w * 0.90f, h * 0.46f, w * 0.74f, h * 0.64f)
        cubicTo(w * 0.60f, h * 0.78f, w * 0.38f, h * 0.76f, w * 0.26f, h * 0.66f)
    }
    drawPath(
        loop,
        color = color,
        style = Stroke(
            width = sw * 1.05f,
            cap = StrokeCap.Round,
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(sw * 2.2f, sw * 2.0f), 0f),
        ),
    )
    // Lasso knot + short tail
    drawCircle(color = color, radius = sw * 1.15f, center = Offset(w * 0.32f, h * 0.71f))
    drawLine(
        color = color,
        start = Offset(w * 0.32f, h * 0.71f),
        end = Offset(w * 0.22f, h * 0.88f),
        strokeWidth = sw,
        cap = StrokeCap.Round,
    )
}

/** Crisp geometric shapes cluster (triangle + circle + square). */
private fun DrawScope.drawShapes(color: Color, sw: Float) {
    val w = size.width
    val h = size.height
    val tri = Path().apply {
        moveTo(w * 0.42f, h * 0.14f)
        lineTo(w * 0.68f, h * 0.54f)
        lineTo(w * 0.16f, h * 0.54f)
        close()
    }
    drawPath(tri, color = color, style = Stroke(sw, join = StrokeJoin.Round))
    drawCircle(
        color = color,
        radius = w * 0.19f,
        center = Offset(w * 0.70f, h * 0.68f),
        style = Stroke(sw),
    )
    drawRoundRect(
        color = color,
        topLeft = Offset(w * 0.16f, h * 0.54f),
        size = Size(w * 0.30f, h * 0.30f),
        cornerRadius = CornerRadius(sw, sw),
        style = Stroke(sw),
    )
}

/** Iconic Goodnotes 6 striped study masking tape strip. */
private fun DrawScope.drawStudyTape(accent: Color, line: Color, isDark: Boolean, sw: Float) {
    val w = size.width
    val h = size.height
    val tapeFill = if (isDark) Color(0xFF4F8FF7).copy(alpha = 0.38f) else Color(0xFFCCE4FF)
    rotate(degrees = -26f, pivot = Offset(w * 0.5f, h * 0.5f)) {
        val tw = w * 0.76f
        val th = h * 0.34f
        val left = (w - tw) / 2f
        val top = (h - th) / 2f
        drawRoundRect(
            color = tapeFill,
            topLeft = Offset(left, top),
            size = Size(tw, th),
            cornerRadius = CornerRadius(sw * 1.2f, sw * 1.2f),
        )
        // Diagonal study-tape stripes
        val stripes = 4
        val step = tw / (stripes + 1)
        for (i in 1..stripes) {
            val sx = left + step * i
            drawLine(
                color = accent.copy(alpha = 0.78f),
                start = Offset(sx - th * 0.25f, top + th),
                end = Offset(sx + th * 0.25f, top),
                strokeWidth = sw * 0.9f,
                cap = StrokeCap.Round,
            )
        }
        drawRoundRect(
            color = line,
            topLeft = Offset(left, top),
            size = Size(tw, th),
            cornerRadius = CornerRadius(sw * 1.2f, sw * 1.2f),
            style = Stroke(sw * 0.95f),
        )
    }
}

/** Insert space: two horizontal page dividers with vertical expand arrows. */
private fun DrawScope.drawInsertSpace(color: Color, sw: Float) {
    val w = size.width
    val h = size.height
    drawLine(color, Offset(w * 0.14f, h * 0.28f), Offset(w * 0.86f, h * 0.28f), sw, cap = StrokeCap.Round)
    drawLine(color, Offset(w * 0.14f, h * 0.72f), Offset(w * 0.86f, h * 0.72f), sw, cap = StrokeCap.Round)
    // Vertical double-arrow between lines
    val cx = w * 0.50f
    drawLine(color, Offset(cx, h * 0.36f), Offset(cx, h * 0.64f), sw, cap = StrokeCap.Round)
    drawLine(color, Offset(cx - w * 0.11f, h * 0.45f), Offset(cx, h * 0.35f), sw, cap = StrokeCap.Round)
    drawLine(color, Offset(cx + w * 0.11f, h * 0.45f), Offset(cx, h * 0.35f), sw, cap = StrokeCap.Round)
    drawLine(color, Offset(cx - w * 0.11f, h * 0.55f), Offset(cx, h * 0.65f), sw, cap = StrokeCap.Round)
    drawLine(color, Offset(cx + w * 0.11f, h * 0.55f), Offset(cx, h * 0.65f), sw, cap = StrokeCap.Round)
}

/** Goodnotes 6 Text Box icon: crisp T centered inside a clean rounded box frame. */
private fun DrawScope.drawTextBox(color: Color, sw: Float) {
    val w = size.width
    val h = size.height
    drawRoundRect(
        color = color,
        topLeft = Offset(w * 0.14f, h * 0.16f),
        size = Size(w * 0.72f, h * 0.68f),
        cornerRadius = CornerRadius(sw * 2f, sw * 2f),
        style = Stroke(sw),
    )
    // Crisp T inside box
    drawLine(color, Offset(w * 0.32f, h * 0.34f), Offset(w * 0.68f, h * 0.34f), sw * 1.1f, cap = StrokeCap.Round)
    drawLine(color, Offset(w * 0.50f, h * 0.34f), Offset(w * 0.50f, h * 0.68f), sw * 1.1f, cap = StrokeCap.Round)
    drawLine(color, Offset(w * 0.42f, h * 0.68f), Offset(w * 0.58f, h * 0.68f), sw * 0.95f, cap = StrokeCap.Round)
}
