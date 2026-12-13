package com.xnotes.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.xnotes.R
import com.xnotes.core.tools.Tool
import com.xnotes.core.tools.ToolbarItem
import com.xnotes.core.tools.WidthPresets
import com.xnotes.core.tools.WritingBar
import com.xnotes.ui.icons.XnotesIcons
import com.xnotes.ui.theme.LocalPalette
import com.xnotes.ui.theme.toComposeColor

@Composable
internal fun ExtraTools(editor: Editor, bar: WritingBar) {
    var expanded by remember(editor) { mutableStateOf(false) }
    Box {
        ToolbarIcon(XnotesIcons.more, stringResource(R.string.gn_more_tools), active = expanded || editor.wandEnabled) {
            expanded = true
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            for (item in bar.overflow) {
                MenuItem(stringResource(item.labelRes), itemIcon(item)) {
                    expanded = false
                    if (item == ToolbarItem.WAND) editor.toggleWand()
                    else Tool.fromId(item.id)?.let(editor::selectTool)
                }
            }
        }
    }
}

@Composable
private fun WidthButtons(editor: Editor, tool: Tool) {
    val bar = LocalBar.current
    val palette = LocalPalette.current
    val config = editor.toolConfig(tool)
    val values = editor.widthsFor(tool)
    var editing by remember(editor, tool) { mutableStateOf<Int?>(null) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        values.forEachIndexed { index, width ->
            val active = width == config.baseWidth
            val description = stringResource(R.string.gn_width, width.toInt())
            val accent = palette.accent.toComposeColor()
            val tint = if (active) accent else palette.textDim.toComposeColor()
            val size = (bar.button - 6.dp).coerceAtLeast(32.dp)
            Box {
                Tooltip(description, hint = if (active) stringResource(R.string.tip_tap_for_settings) else null) {
                    Box(
                        Modifier.size(size).clip(RoundedCornerShape(9.dp))
                            .then(if (active) Modifier.background(accent.copy(alpha = 0.14f)) else Modifier)
                            .semantics { selected = active; contentDescription = description }
                            .clickable(role = Role.Button) {
                                if (active) editing = index
                                else editor.updateToolConfig(tool, editor.toolConfig(tool).copy(baseWidth = width))
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        if (tool == Tool.ERASER) {
                            Box(Modifier.size((6 + index * 5).dp).background(tint, CircleShape))
                        } else {
                            val scale = if (tool == Tool.HIGHLIGHTER) 0.32 else 1.0
                            Box(Modifier.size(20.dp, (width * scale).toFloat().coerceIn(1.6f, 14f).dp).background(tint, CircleShape))
                        }
                    }
                }
                if (editing == index) {
                    val range = WidthPresets.range(tool, values, index)
                    var current by remember { mutableStateOf(width) }
                    fun save() {
                        editor.saveWidths(tool, values.toMutableList().also { it[index] = current })
                        editing = null
                    }
                    ToolMenu(stringResource(tool.labelRes), onDismiss = ::save, width = 246.dp) {
                        if (range.start < range.endInclusive) {
                            MenuSlider(stringResource(R.string.caption_width), current.toFloat(),
                                range.start.toFloat()..range.endInclusive.toFloat()) {
                                current = it.toDouble()
                                editor.updateToolConfig(tool, editor.toolConfig(tool).copy(baseWidth = current))
                            }
                        }
                        MenuItem(stringResource(R.string.reset), XnotesIcons.undo) {
                            val defaults = WidthPresets.defaults(tool)
                            editor.saveWidths(tool, defaults)
                            editor.updateToolConfig(tool, editor.toolConfig(tool).copy(baseWidth = defaults[index]))
                            editing = null
                        }
                    }
                }
            }
        }
    }
}

/** Keep the same color selection rules for customized and compact toolbars. */
internal class InkSlots(private val editor: Editor, private val tool: Tool) {
    private val marker = tool == Tool.HIGHLIGHTER
    val colors = (if (marker) editor.markerColors else editor.toolbarColors).take(editor.toolbarColorCount)
    val index = (if (marker) editor.markerIndex else editor.activeColorIndex).coerceIn(colors.indices)
    val active = editor.toolConfig(tool).colorOverride ?: colors[index]

    fun pick(i: Int) {
        val config = editor.toolConfig(tool)
        if (config.colorOverride != null) editor.updateToolConfig(tool, config.copy(colorOverride = null))
        if (marker) editor.pickMarker(i) else editor.pickColor(i)
    }

    @Composable
    fun Picker(i: Int, onDismiss: () -> Unit) {
        if (marker) {
            ColorPickerPopup(initial = colors[i], recents = editor.recentColors, onDismiss = onDismiss,
                onPick = { editor.pickMarker(i, it) })
        } else ColorSwitcherPopup(editor, i, onDismiss)
    }
}

@Composable
internal fun InkSwatch(editor: Editor, slots: InkSlots, i: Int, edit: () -> Unit, picked: () -> Unit = {}) {
    val color = slots.colors[i]
    val selected = i == slots.index && color == slots.active
    Swatch(color.toComposeColor(), selected, drag = editor, ink = color) {
        if (selected) edit() else {
            slots.pick(i)
            picked()
        }
    }
}

/** With little room, the color dot opens the same presets in a small palette. */
@Composable
internal fun WritingControls(editor: Editor, compact: Boolean) {
    val tool = editor.tool
    val widths = WidthPresets.supports(tool)
    val slots = InkSlots(editor, tool)
    val colors = slots.colors
    var show by remember(editor, compact, tool) { mutableStateOf(false) }
    var picker by remember(editor, tool, colors.size) { mutableStateOf<Int?>(null) }
    @Composable
    fun Swatches() {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            val columns = if (compact) 5 else colors.size.coerceAtLeast(1)
            colors.indices.chunked(columns).forEach { row ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    for (i in row) key(i) {
                        InkSwatch(editor, slots, i, edit = { show = false; picker = i }, picked = { show = false })
                    }
                }
            }
        }
    }
    Box {
        if (compact) {
            val color = slots.active
            val label = stringResource(R.string.gn_ink_options)
            Box(
                Modifier.size(LocalBar.current.button).clip(CircleShape).semantics { contentDescription = label }
                    .clickable(role = Role.Button) { show = true },
                contentAlignment = Alignment.Center,
            ) {
                Icon(XnotesIcons.palette, null, tint = LocalPalette.current.textDim.toComposeColor(), modifier = Modifier.size(24.dp))
                Box(Modifier.align(Alignment.BottomEnd).padding(5.dp).size(12.dp).background(color.toComposeColor(), CircleShape))
            }
            DropdownMenu(expanded = show, onDismissRequest = { show = false }) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (widths) WidthButtons(editor, tool)
                    Swatches()
                }
            }
        } else Row(verticalAlignment = Alignment.CenterVertically) {
            if (widths) {
                WidthButtons(editor, tool)
                Separator()
            }
            Swatches()
        }
        picker?.let { index -> slots.Picker(index) { picker = null } }
    }
}
