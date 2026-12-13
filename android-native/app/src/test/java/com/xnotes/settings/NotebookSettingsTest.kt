package com.xnotes.settings

import com.xnotes.core.tools.InkPalette
import com.xnotes.core.tools.Tool
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NotebookSettingsTest {
    @Test fun oldSettingsGetSeparateMarkerSlotsAndKeepTheirSelectedTool() {
        assertEquals(Tool.PEN, Settings.fromJson(JSONObject()).lastTool)
        val old = Settings.fromJson(JSONObject().put("last_tool", "pan").put("active_color", 2))
        assertEquals(Tool.PAN, old.lastTool)
        assertEquals(2, old.activeColor)
        assertEquals(0, old.markerIndex)
        assertEquals(InkPalette.markers, old.markerColors)
    }

    @Test fun penAndMarkerSettingsRoundTripIndependently() {
        val s = Settings(
            markerColors = InkPalette.markers.reversed(), markerIndex = 3, activeColor = 1,
            widthPresets = mapOf(Tool.PEN to listOf(2.0, 4.0, 7.0), Tool.HIGHLIGHTER to listOf(7.0, 19.0, 34.0)),
        )
        val back = Settings.fromJson(s.toJson())
        assertEquals(s.markerColors, back.markerColors)
        assertEquals(s.toolbarColorsLight, back.toolbarColorsLight)
        assertEquals(1, back.activeColor)
        assertEquals(3, back.markerIndex)
        assertEquals(s.widthPresets, back.widthPresets)
    }

    @Test fun selectingTheSameSortReversesIt() {
        val byName = ExplorerView().sortedByKey(ExplorerSortKey.NAME)
        assertFalse(byName.descending)
        assertTrue(byName.sortedByKey(ExplorerSortKey.NAME).descending)
        val byDate = byName.sortedByKey(ExplorerSortKey.MODIFIED)
        assertTrue(byDate.descending)
        assertFalse(byDate.sortedByKey(ExplorerSortKey.MODIFIED).descending)
    }
}
