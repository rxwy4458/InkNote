package com.xnotes.core

import com.xnotes.modules.*
import com.xnotes.core.model.*
import com.xnotes.core.infinite.BackgroundPattern
import com.xnotes.format.DocumentCodec
import java.io.ByteArrayOutputStream
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class TemplateKitTest {
    @Test fun packsKeepOnlySelectedTemplatesAndRejectBrokenMembers() {
        val all = Preset.modules.values.map { Preset(it.title,it,it.defaults) }
        val selected = listOf(all.first(), all.last())
        val raw = TemplatePack.write(selected)
        assertEquals(selected.map { it.name }, TemplatePack.read(raw).map { it.name })
        assertEquals(selected.first().encode(),TemplatePack.write(selected.take(1)))
        assertTrue(runCatching { TemplatePack.read(raw.replace("discussion","unknown")) }.isFailure)
        assertTrue(runCatching { TemplatePack.write(emptyList()) }.isFailure)
        assertTrue(runCatching { TemplatePack.write(List(101) { all.first() }) }.isFailure)
    }

    @Test fun availableRecipesStayIndependentAndRoundTrip() {
        assertEquals(setOf("a4","infinite","discussion"), Preset.modules.keys)
        for ((_, module) in Preset.modules) {
            val raw = Preset("示例", module, module.defaults).encode()
            val copy = Preset.decode(raw)
            assertSame(module, copy.module)
            val a = module.create(copy.data, "a", 1000)
            val b = module.create(copy.data, "b", 2000)
            if (a is Created.Note && b is Created.Note) {
                assertNotSame(a.value.pages.first(), b.value.pages.first())
                assertNull(a.value.pages.single().scrollPaper)
                assertEquals(module == PostModule, a.value.studyData != null)
            } else assertTrue(a is Created.Plane && b is Created.Plane)
        }
    }
    @Test fun cannotLoadMixedUnknownOrOversizedSettings() {
        val raw = Preset("Example", PlaneModule, PlaneModule.defaults).encode()
        for (bad in listOf(raw.replace("infinite","discussion"), raw.replace("infinite","a4"),
            raw.replace("infinite","free"), raw.replace("infinite","custom"), raw + "{}", "x".repeat(65537),
            JSONObject(raw).put("version", 2).toString(), JSONObject(raw).put("settings",PlaneModule.defaults.put("spacingMm",0)).toString(),
            JSONObject(raw).put("settings", PlaneModule.defaults.put("width", 123)).toString())) {
            assertTrue(runCatching { Preset.decode(bad) }.isFailure)
        }
    }
    @Test fun postStartsWithFreshIdsAndAnUnpublishedDraft() {
        val d = PostModule.defaults.put("order","newest").put("starter","## Question")
        fun fresh() = JSONObject((PostModule.create(d,"new",5L) as Created.Note).value.studyData!!)
        val a=fresh()
        assertEquals("## Question",a.getJSONObject("draft").getString("text"))
        assertNotEquals(a.getJSONObject("draft").getString("pageId"),fresh().getJSONObject("draft").getString("pageId"))
        assertEquals(0,a.getJSONArray("pages").getJSONObject(0).getJSONArray("comments").length())
    }
    @Test fun marginStaysAtOneWorldCoordinate() {
        val bg = Ruling(margin = true).asBackground(150)
        val point = BackgroundPattern.resolve(bg,1.0,0.0,0.0).marginXPx
        assertEquals((point-30)*3, BackgroundPattern.resolve(bg,3.0,30.0,10.0).marginXPx, .00001)
    }
}
