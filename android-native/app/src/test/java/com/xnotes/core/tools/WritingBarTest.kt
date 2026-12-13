package com.xnotes.core.tools

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WritingBarTest {
    @Test fun everyToolIsReachableOnceAcrossHeaderAndBar() {
        for (tool in Tool.entries) for (header in listOf(true, false)) for (pdf in listOf(true, false)) {
            val bar = WritingBar.forNote(tool, pdf, header)
            val fixed = listOf(ToolbarItem.UNDO, ToolbarItem.REDO, ToolbarItem.COLORS)
            val navigation = if (header) listOf(ToolbarItem.HOME, ToolbarItem.SEARCH, ToolbarItem.SIDEBAR) else emptyList()
            val all = bar.tools + bar.overflow + fixed + navigation
            val expected = ToolbarItem.entries.filter { pdf || it != ToolbarItem.MARKUP }
            assertEquals(expected.size, all.size)
            assertEquals(expected.toSet(), all.toSet())
        }
    }

    @Test fun choosingASecondaryPenPromotesItBesideThePen() {
        val bar = WritingBar.forNote(Tool.CALLIGRAPHY, pdf = false, header = true)
        assertEquals(listOf(ToolbarItem.PEN, ToolbarItem.CALLIGRAPHY), bar.tools.take(2))
        assertFalse(ToolbarItem.CALLIGRAPHY in bar.overflow)
        assertTrue(ToolbarItem.CALLIGRAPHY in WritingBar.forNote(Tool.PEN, false, true).overflow)
    }

    @Test fun eachWidthCanBeEditedWithoutCrossingItsNeighbors() {
        for (tool in Tool.entries.filter { WidthPresets.supports(it) }) {
            val defaults = WidthPresets.defaults(tool)
            assertEquals(3, defaults.size)
            assertEquals(ToolDefaults.configFor(tool).baseWidth, defaults[1], 0.0)
            for (i in defaults.indices) {
                val range = WidthPresets.range(tool, defaults, i)
                assertTrue(defaults[i] in range)
                if (i > 0) assertTrue(range.start > defaults[i - 1])
                if (i < 2) assertTrue(range.endInclusive < defaults[i + 1])
            }
        }
    }

    @Test fun damagedWidthsFallBackToToolDefaults() {
        val expected = WidthPresets.defaults(Tool.PEN)
        for (invalid in listOf(emptyList(), listOf(1.0, 2.0, 2.0), listOf(Double.NaN, 4.0, 7.0))) {
            assertEquals(expected, WidthPresets.normalize(Tool.PEN, invalid))
        }
        assertEquals(listOf(1.0, 5.0, 20.0), WidthPresets.normalize(Tool.PEN, listOf(-1.0, 5.2, 100.0)))
    }
}
