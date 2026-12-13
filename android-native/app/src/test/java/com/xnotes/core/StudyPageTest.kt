package com.xnotes.core

import com.xnotes.core.geometry.Rect
import com.xnotes.core.model.Document
import com.xnotes.core.model.PageDiscussion
import com.xnotes.core.model.PagePost
import com.xnotes.core.model.ScrollPaper
import com.xnotes.core.model.deepCopy
import com.xnotes.core.model.snapshot
import com.xnotes.core.text.CharStyle
import com.xnotes.core.text.FlowEditor
import com.xnotes.core.text.FlowPos
import com.xnotes.core.text.FlowRange
import com.xnotes.core.text.LatexPaste
import com.xnotes.core.text.TextFlow
import com.xnotes.format.DocumentCodec
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import org.junit.Assert.*
import org.junit.Test

class StudyPageTest {
    private val root = PagePost("Proof", id = "root", created = 1L)
    private val reply = PagePost("Why?", parent = "root", id = "reply")
    private val nested = PagePost("Induction", parent = "reply", id = "nested")
    private val extra = PagePost("Other", id = "extra", pinned = true, resolved = true)
    private val posts = listOf(root, reply, extra, nested)

    @Test fun threadsKeepContextAndDeleteOnlyTheSelectedBranch() {
        val full = PageDiscussion.rows(posts, "", false)
        assertEquals(listOf(extra, root, reply, nested), full.map { it.post })
        assertEquals(listOf(0, 0, 1, 2), full.map { it.depth })
        assertEquals(listOf(root, reply, nested), PageDiscussion.rows(posts, "induct", true).map { it.post })
        assertEquals(listOf(root), PageDiscussion.rows(posts, "", true, setOf("root")).map { it.post })
        assertEquals(listOf(root, extra), PageDiscussion.remove(posts, "reply"))
    }

    @Test fun freePaperExtendsIndependentlyAndSavesDateAndGuides() {
        val doc = Document.blank()
        val page = doc.pages.single()
        val paper = ScrollPaper(started = 1797000000000L, free = true, spacingMm = 0, margin = false)
        val right = requireNotNull(paper.nextSize(page.width, page.height, Rect(500.0, 0.0, 800.0, 300.0), doc.dpi))
        assertTrue(right.first > page.width)
        assertEquals(page.height, right.second, .001)
        assertNull(paper.nextSize(right.first, right.second, Rect(500.0, 0.0, 800.0, 300.0), doc.dpi))
        val down = requireNotNull(paper.nextSize(right.first, right.second, Rect(0.0, page.height-400, 800.0, 400.0), doc.dpi))
        assertEquals(right.first, down.first, .001)
        assertTrue(down.second > page.height)
        page.width = down.first
        page.height = down.second
        page.scrollPaper = paper.copy(spacingMm = 6, started = paper.started + 86400000L)
        val codec = DocumentCodec(FakeImageCodec(), FakeTextMeasurer())
        val bytes = ByteArrayOutputStream()
        codec.write(doc, bytes)
        val restored = codec.read(ByteArrayInputStream(bytes.toByteArray())).pages.single()
        assertEquals(page.scrollPaper, restored.scrollPaper)
        assertEquals(page.width, restored.width, .1)
        assertEquals(page.height, restored.height, .1)
    }

    @Test fun paperGrowsNearBottomAndLeavesAWholeSheetViewAlone() {
        val paper = ScrollPaper()
        val lower = Rect(0.0, 2010.0, 1000.0, 860.0)
        assertTrue(paper.needsMore(1000.0, 3000.0, lower))
        assertFalse(paper.copy(extend = false).needsMore(1000.0, 3000.0, lower))
        assertFalse(paper.needsMore(1000.0, 3000.0, Rect(0.0, -2.0, 1000.0, 3300.0)))
    }

    @Test fun saveSnapshotsAndDuplicatedPagesKeepTheirOwnDiscussionAndGuides() {
        val doc = Document.blank()
        val page = doc.pages.single()
        val paper = ScrollPaper(1797000000000L, 0, margin = false, stamp = true, extend = false)
        page.scrollPaper = paper
        page.posts = posts
        val snapshot = doc.snapshot()
        val copy = page.deepCopy(FakeTextMeasurer())
        page.posts = emptyList()
        assertEquals(posts, copy.posts)
        assertEquals(paper, copy.scrollPaper)
        val codec = DocumentCodec(FakeImageCodec(), FakeTextMeasurer())
        val bytes = ByteArrayOutputStream()
        codec.write(snapshot, bytes)
        val back = codec.read(ByteArrayInputStream(bytes.toByteArray())).pages.single()
        assertEquals(paper, back.scrollPaper)
        assertEquals(posts, back.posts)
    }

    @Test fun studyDocumentsSurviveSnapshotsAndBundleRoundTrips() {
        val codec = DocumentCodec(FakeImageCodec(), FakeTextMeasurer())
        for (data in listOf(
            """{"kind":"board","blocks":[{"text":"笔记","x":28,"y":990000}],"ink":[]}""",
            """{"kind":"discussion","draft":{"text":"草稿"},"pages":[{"nextFloorNumber":7}]}""",
            null,
        )) {
            val doc = Document.blank().also { it.studyData = data }
            val save = doc.snapshot()
            assertEquals(data, doc.deepCopy(FakeTextMeasurer()).studyData)
            doc.studyData = "edited"
            val bytes = ByteArrayOutputStream()
            codec.write(save, bytes)
            assertEquals(data, codec.read(ByteArrayInputStream(bytes.toByteArray())).studyData)
        }
    }

    @Test fun mathPasteReplacesSelectionAndUndoesAsOneCommand() {
        val flow = TextFlow()
        val ed = FlowEditor(flow)
        ed.insertText(FlowPos.START, "A_B")
        val paste = requireNotNull(LatexPaste.parse("题目 \\(x^2\\)\n\\[\\frac{a}{b}\\]"))
        val (cmd, end) = ed.pasteMath(FlowRange(FlowPos(0, 1), FlowPos(0, 2)), paste, CharStyle(bold = true))
        assertEquals("A题目 x^2\n\\frac{a}{b}B", flow.plainText())
        assertEquals(FlowPos(1, 11), end)
        val math = flow.paragraphs.flatMap { it.runs }.filter { it.style.math }
        assertEquals(listOf(false, true), math.map { it.style.mathDisplay })
        assertTrue(math.all { it.style.bold })
        assertFalse(flow.paragraphs.last().runs.last().style.math)
        requireNotNull(cmd).undo()
        assertEquals("A_B", flow.plainText())
        cmd.redo()
        assertEquals("A题目 x^2\n\\frac{a}{b}B", flow.plainText())
    }
}
