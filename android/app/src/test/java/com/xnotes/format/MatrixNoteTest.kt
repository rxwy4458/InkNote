package com.xnotes.format

import com.xnotes.core.FakeImageCodec
import com.xnotes.core.FakeTextMeasurer
import com.xnotes.core.model.*
import com.xnotes.core.stroke.Sample
import com.xnotes.core.tools.Tool
import com.xnotes.core.tools.ToolConfig
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.nio.file.Files

class MatrixNoteTest {
    private val measurer = FakeTextMeasurer()
    private val codec = DocumentCodec(FakeImageCodec(), measurer)
    private fun ink(x: Double) = Stroke(Tool.PEN, ToolConfig(), listOf(Sample(x, 4.0, 1.0), Sample(x, 20.0, 1.0)))
    private fun roundtrip(doc: Document): Document {
        val buf = ByteArrayOutputStream()
        codec.write(doc.deepCopy(measurer), buf)
        return codec.read(buf.toByteArray().inputStream(), imageDir = Files.createTempDirectory("matrix").toFile())
    }

    @Test fun pinnedLayersAreVisibleButNotErasableFromDraft() {
        val doc = Document.blank(1)
        val p = doc.pages.single()
        p.matrix = MatrixGrid()
        p.items.add(ink(1.0))
        p.matrix!!.snapshot(p).pin().addLayer().applyTo(p)
        assertTrue(p.items.isEmpty())
        p.items.add(ink(2.0))
        assertEquals(2, p.visibleItems.size)
        p.matrix!!.snapshot(p).addLayer().applyTo(p)
        assertEquals(1, p.visibleItems.size)
        val q = roundtrip(doc).pages.single()
        val grid = q.matrix!!.snapshot(q)
        assertEquals(3, grid.template.layers.size)
        grid.layer(1).applyTo(q)
        assertEquals(2.0, (q.items.single() as Stroke).xAt(0), 0.001)
        assertEquals(2, q.visibleItems.size)
        val fork = grid.fork(measurer)
        assertEquals(2, fork.template.layers.size)
        assertNotSame(grid.template.layers[0].ink.single(), fork.template.layers[0].ink.single())
        val merged = grid.layer(1).merge()
        assertEquals(2, merged.layer.ink.size)
        merged.applyTo(q)
        assertEquals(2, q.items.size)
        grid.applyTo(q)
        assertTrue(q.items.isEmpty())
    }

    @Test fun plainNotesRemainPlainAndTemplateSelectionIsIndependent() {
        val doc = Document.blank(2)
        val p = doc.pages[0]
        MatrixGrid().addLayer().addTemplate().applyTo(p)
        p.items.add(ink(8.0))
        p.matrix!!.snapshot(p).template(0).applyTo(p)
        val saved = roundtrip(doc)
        assertNull(saved.pages[1].matrix)
        val grid = saved.pages[0].matrix!!
        assertEquals(1, grid.template.active)
        assertEquals(1, grid.template(1).layer.ink.size)
        assertEquals(1, grid.removeTemplate().removeLayer().template.layers.size)
    }
}
