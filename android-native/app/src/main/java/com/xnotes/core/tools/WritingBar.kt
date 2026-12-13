package com.xnotes.core.tools

/** Compact presentation of the factory layout. Customized sections render in their saved order. */
data class WritingBar(val tools: List<ToolbarItem>, val overflow: List<ToolbarItem>) {
    companion object {
        private val main = listOf(
            ToolbarItem.PEN, ToolbarItem.ERASER, ToolbarItem.TEXT_BOX, ToolbarItem.RULER,
            ToolbarItem.HIGHLIGHTER, ToolbarItem.LASSO, ToolbarItem.SHAPE, ToolbarItem.TEXT,
            ToolbarItem.IMAGE, ToolbarItem.TAPE, ToolbarItem.MARKUP,
        )
        private val extra = listOf(
            ToolbarItem.CALLIGRAPHY, ToolbarItem.DASHED, ToolbarItem.SPEED, ToolbarItem.TAPER,
            ToolbarItem.PAN, ToolbarItem.SELECT, ToolbarItem.INSERT_SPACE,
            ToolbarItem.SCREENSHOT, ToolbarItem.WAND,
        )

        fun forNote(active: Tool, pdf: Boolean, header: Boolean): WritingBar {
            val promoted = extra.firstOrNull { it.id == active.id }
            val tools = buildList {
                if (!header) {
                    add(ToolbarItem.HOME)
                    add(ToolbarItem.SIDEBAR)
                    add(ToolbarItem.SEARCH)
                }
                for (item in main) {
                    if (item == ToolbarItem.MARKUP && !pdf) continue
                    add(item)
                    if (item == ToolbarItem.PEN && promoted != null) add(promoted)
                }
            }
            return WritingBar(tools, extra.filterNot { it == promoted })
        }
    }
}

/** Three independent widths per tool in document pixels, separate from the style copied into each stroke. */
object WidthPresets {
    fun defaults(tool: Tool): List<Double> = when (tool) {
        Tool.HIGHLIGHTER -> listOf(8.0, 16.0, 32.0)
        Tool.ERASER -> listOf(10.0, 24.0, 48.0)
        Tool.CALLIGRAPHY -> listOf(3.0, 6.0, 10.0)
        Tool.SPEED, Tool.TAPER -> listOf(2.0, 4.0, 8.0)
        else -> listOf(1.0, 3.0, 6.0)
    }

    fun supports(tool: Tool) = tool.isStroke || tool == Tool.ERASER

    fun normalize(tool: Tool, values: List<Double>): List<Double> {
        val fallback = defaults(tool)
        if (values.size != fallback.size || values.any { !it.isFinite() }) return fallback
        return values.map { ToolConversions.snapWidth(tool, it) }.takeIf { it[0] < it[1] && it[1] < it[2] } ?: fallback
    }

    fun range(tool: Tool, values: List<Double>, index: Int): ClosedFloatingPointRange<Double> {
        val full = ToolConversions.widthRange(tool)
        val low = values.getOrNull(index - 1)?.plus(1.0) ?: full.start
        val high = values.getOrNull(index + 1)?.minus(1.0) ?: full.endInclusive
        return low..high
    }
}
