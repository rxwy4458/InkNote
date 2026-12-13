package com.xnotes.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.unit.sp
import com.xnotes.core.model.Rgba
import com.xnotes.core.text.LatexPaste
import com.xnotes.platform.MathRendering
import com.xnotes.ui.theme.toComposeColor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.ceil

/** Only cache the rendered preview in composition. The editable post always keeps its source. */
@Composable
internal fun PostText(body: String, color: Rgba, modifier: Modifier = Modifier) {
    val parsed = remember(body) { LatexPaste.parse(body) }
    if (parsed == null) {
        Text(body, modifier = modifier, fontSize = 15.sp, lineHeight = 23.sp, color = color.toComposeColor())
        return
    }
    val previews by produceState<Map<Int, ImageBitmap>>(emptyMap(), parsed, color) {
        value = emptyMap()
        value = withContext(Dispatchers.Default) {
            val images = mutableMapOf<Int, ImageBitmap>()
            for ((i, span) in parsed.spans.withIndex()) {
                val tex = parsed.text.substring(span.start, span.end)
                val box = MathRendering.measure(tex, 12.0, span.display) ?: continue
                if (box.width !in 0.01..4096.0 || box.height !in 0.01..1024.0) continue
                val scale = minOf(2.0, 1080.0 / box.width, 500.0 / box.height)
                val bmp = Bitmap.createBitmap(ceil(box.width * scale).toInt() + 4,
                    ceil(box.height * scale).toInt() + 4, Bitmap.Config.ARGB_8888)
                val canvas = Canvas(bmp)
                canvas.translate(2f, 2f)
                canvas.scale(scale.toFloat(), scale.toFloat())
                MathRendering.draw(canvas, MathRendering.Ink(), tex, 0.0, box.ascent, 12.0,
                    color, span.display, scale.toFloat(), MathRendering.Pace.WAIT)
                images[i] = bmp.asImageBitmap()
            }
            images
        }
    }
    val slots = mutableMapOf<String, InlineTextContent>()
    val label = buildAnnotatedString {
        var at = 0
        for ((i, span) in parsed.spans.withIndex()) {
            append(parsed.text.substring(at, span.start))
            val tex = parsed.text.substring(span.start, span.end)
            val image = previews[i]
            if (image == null) {
                append(tex)
            } else {
                val scale = minOf(0.32f, 175f / image.width, 98f / image.height)
                val id = "math$i"
                slots[id] = InlineTextContent(Placeholder((image.width * scale).sp,
                    (image.height * scale).sp, PlaceholderVerticalAlign.TextCenter)) {
                    Image(bitmap = image, contentDescription = tex)
                }
                appendInlineContent(id, tex)
            }
            at = span.end
        }
        append(parsed.text.substring(at))
    }
    Text(label, modifier = modifier, inlineContent = slots, fontSize = 15.sp, lineHeight = 23.sp, color = color.toComposeColor())
}
