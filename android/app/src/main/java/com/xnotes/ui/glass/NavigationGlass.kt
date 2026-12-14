package com.xnotes.ui.glass

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import com.xnotes.ui.theme.LocalPalette
import com.xnotes.ui.theme.toComposeColor

/** Icons on the navigation lens sit on a light or dark tint, even with a custom accent. */
internal val LocalNavigationInk = compositionLocalOf { Color.Unspecified }

/** Observe the press without consuming the toolbar's scrolling, tab dragging or long presses. */
@Composable
internal fun Modifier.followLight(): Modifier {
    val contact = remember { mutableStateOf(Offset.Zero) }
    var touching by remember { mutableStateOf(false) }
    val power = animateFloatAsState(if (touching) 1f else 0f,
        spring(dampingRatio = .74f, stiffness = 480f), label = "reflection")
    return pointerInput(Unit) {
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            contact.value = down.position
            touching = true
            try {
                while (true) {
                    val finger = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id } ?: break
                    if (!finger.pressed) break
                    contact.value = finger.position
                }
            } finally { touching = false }
        }
    }.drawWithContent {
        val amount = power.value.coerceIn(0f, 1f)
        if (amount > .002f) {
            drawRect(Brush.radialGradient(listOf(Color.White.copy(alpha = .34f * amount), Color.Transparent),
                contact.value, 78.dp.toPx() * (.7f + .3f * amount)))
        }
        drawContent()
    }
}

/** The library is not part of the editor's scene. Only this tinted light field feeds the tab lens.
 * The writing toolbar has a separate backdrop supplied by the actual page. */
@Composable
internal fun NavigationGlass(modifier: Modifier, content: @Composable () -> Unit) {
    val palette = LocalPalette.current
    val look = LocalGlassLook.current
    val accent = palette.accent.toComposeColor()
    if (!look.on) {
        Box(modifier.background(accent)) { content() }
        return
    }
    val base = palette.desk.toComposeColor().copy(alpha = 1f)
    val dark = palette.isDark
    val backdrop = rememberGlassBackdrop()
    val light = remember { mutableStateOf(.22f) }
    val lens = CircleShape
    Box(modifier.background(base)) {
        Box(Modifier.matchParentSize()
            .then(if (look.shown) Modifier.glassSource(backdrop) else Modifier)
            .drawBehind {
                drawRect(Brush.horizontalGradient(listOf(
                    lerp(base,accent,.16f), lerp(base,accent,.48f), lerp(base,accent,.12f),
                    lerp(base,accent,.32f), lerp(base,accent,.10f))))
                drawRect(Brush.radialGradient(listOf(accent.copy(alpha = if (dark) .29f else .32f), Color.Transparent),
                    Offset(size.width * light.value, size.height * 1.1f), size.height * 2.4f))
            })
        CompositionLocalProvider(LocalGlassBackdrop provides backdrop.takeIf { look.shown },
            LocalNavigationInk provides lerp(palette.text.toComposeColor(), accent, .42f)) {
            val material = if (glassHere()) Modifier.glass(lens, lifted = false, navigation = true)
                else Modifier.background(palette.panel.toComposeColor().copy(alpha = .42f + .36f * look.level), lens)
            Box(Modifier.fillMaxSize().padding(horizontal = 5.dp, vertical = 2.dp)
                .then(material).clip(lens).polish(dark)
                .pointerInput(Unit) {
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                        light.value = (down.position.x / size.width.coerceAtLeast(1)).coerceIn(0f,1f)
                    }
                }
                .followLight().padding(horizontal = 2.dp), contentAlignment = Alignment.Center) {
                content()
            }
        }
    }
}

/** Catch light along both curved edges. The center is kept clear for icons. */
internal fun Modifier.polish(dark: Boolean) = drawWithContent {
    val path = Path().apply { addOutline(CircleShape.createOutline(size, layoutDirection, this@drawWithContent)) }
    drawPath(path, Brush.verticalGradient(listOf(
        Color.White.copy(alpha = if (dark) .10f else .22f), Color.Transparent,
        Color.Black.copy(alpha = if (dark) .12f else .035f))))
    drawPath(path, Brush.linearGradient(listOf(Color.White.copy(alpha = .78f),
        Color.White.copy(alpha = .12f), Color.White.copy(alpha = .46f))),
        style = Stroke(1.dp.toPx()))
    drawContent()
}

@Composable
internal fun navigationInk(): Color {
    val ink = LocalNavigationInk.current
    return if (ink == Color.Unspecified) LocalPalette.current.onAccent.toComposeColor() else ink
}
