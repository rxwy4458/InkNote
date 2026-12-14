package com.xnotes.core

import com.xnotes.core.model.StudyData
import com.xnotes.core.model.TextItem
import com.xnotes.format.CanvasCodec
import com.xnotes.format.DocumentCodec
import java.io.File
import org.junit.Assert.*
import org.junit.Test
import org.junit.Assume

class PortableContractTest {
    @Test fun retiredBoardCannotBeCreated() {
        assertTrue(runCatching { StudyData.newFile("board", "test", 1L) }.isFailure)
    }

    @Test fun desktopFilesSurviveNativeEditingCodec() {
        val dir = File("build/shared-notes")
        Assume.assumeTrue(dir.isDirectory)
        val notes = DocumentCodec(FakeImageCodec(), FakeTextMeasurer())
        for (title in listOf("notebook", "matrix", "discussion")) {
            val note = File(dir, title).inputStream().use { notes.read(it) }
            val page = note.pages.single()
            when (title) {
                "discussion" -> assertTrue(requireNotNull(note.studyData).contains("帖子"))
                "notebook" -> assertEquals("中英 ABC", page.items.filterIsInstance<TextItem>().single().text)
                "matrix" -> {
                    assertTrue(requireNotNull(page.matrix).template.layers.first().pinned)
                    assertEquals(3, page.visibleItems.size)
                }
            }
            File(dir, title + ".android").outputStream().use { notes.write(note, it) }
        }
        val canvas = CanvasCodec(FakeImageCodec(), FakeTextMeasurer())
        val plane = File(dir, "plane").inputStream().use { canvas.read(it) }
        assertEquals(1, plane.items.size)
        File(dir, "plane.android").outputStream().use { canvas.write(plane, it) }
    }
}
