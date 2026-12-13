package com.xnotes.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.xnotes.R
import com.xnotes.core.model.Page
import com.xnotes.core.model.ScrollPaper
import com.xnotes.core.util.DocumentKind
import com.xnotes.ui.icons.XnotesIcons

@Composable
internal fun StudyActions(root: Editor) {
    val pane = root.active
    val tabs = root.tabs
    val strip = tabs.strip
    var splitMenu by remember { mutableStateOf(false) }
    Box {
        DocumentAction(XnotesIcons.split, stringResource(R.string.gn_split), strip.split) { splitMenu = true }
        DropdownMenu(expanded = splitMenu, onDismissRequest = { splitMenu = false }) {
            if (strip.split) {
                MenuItem(stringResource(R.string.gn_swap), XnotesIcons.swapSides) {
                    splitMenu = false
                    strip.current?.let { tabs.swapSides(it) }
                }
                MenuItem(stringResource(R.string.gn_balance), XnotesIcons.split) {
                    splitMenu = false
                    root.splitRatio = 0.5f
                }
                for ((label, direction) in listOf(
                    R.string.gn_horizontal to true, R.string.gn_vertical to false, R.string.gn_auto to null,
                )) {
                    MenuItem(stringResource(label), if (root.splitHorizontal == direction) XnotesIcons.check else null) {
                        root.splitHorizontal = direction
                        splitMenu = false
                    }
                }
                MenuItem(stringResource(R.string.gn_exit_split), XnotesIcons.close) {
                    splitMenu = false
                    strip.shown.firstOrNull { it != strip.current }?.let { tabs.separate(it) }
                }
                MenuDivider()
            }
            MenuCaption(stringResource(R.string.gn_beside))
            val others = strip.order.filterNot { it in strip.shown }
            for (id in others) {
                MenuItem(tabs.titleOf(id), XnotesIcons.file) {
                    splitMenu = false
                    tabs.beside(id)
                }
            }
            val recent = root.recentDocs.filter { tabs.tabFor(it.uri) == null }.take(6)
            for (doc in recent) {
                MenuItem(DocumentKind.stripSuffix(doc.name), XnotesIcons.clock) {
                    splitMenu = false
                    tabs.openBeside(doc.uri)
                }
            }
            if (recent.isEmpty() && others.isEmpty()) {
                MenuItem(stringResource(R.string.gn_pick_second), XnotesIcons.folder) {
                    splitMenu = false
                    tabs.showHome()
                }
            }
        }
    }
    if (pane.canvasOpen || !pane.noteOpen) return
    val study = pane.studyDocument
    if (study != null) {
        val post = remember(study) { study.studyData.orEmpty().take(500).contains("\"discussion\"") }
        if (post) {
            var open by remember(study) { mutableStateOf(false) }
            DocumentAction(XnotesIcons.copy, "讨论帖模板", open) { open = true }
            if (open) {
                val module = com.xnotes.modules.PostModule
                TemplateCenter(com.xnotes.modules.Preset("讨论帖", module, module.defaults), { open = false })
            }
        }
        return
    }
    val page = remember(pane, pane.contentVersion, pane.pageIndex, pane.state.document) {
        pane.pageAt(pane.pageIndex)
    } ?: return
    val posts = remember(page, pane.contentVersion) { page.posts }
    val paper = remember(page, pane.contentVersion) { page.scrollPaper }
    var discussion by remember(page) { mutableStateOf(false) }
    Box {
        DocumentAction(XnotesIcons.discussion, stringResource(R.string.gn_discuss), discussion) { discussion = true }
        if (posts.any { it.parent == null && !it.resolved }) {
            Box(Modifier.align(Alignment.TopEnd).offset((-7).dp, 7.dp).size(7.dp)
                .background(Color(0xFFFFCA67), CircleShape))
        }
    }
    if (discussion) PageDiscussionDialog(pane, page, posts) { discussion = false }
    if (page.pdfPage == null && !page.cover && !pane.readOnly) PaperButton(pane, page, paper)
}

@Composable
private fun PaperButton(pane: Editor, page: Page, paper: ScrollPaper?) {
    var showStyle by remember(page) { mutableStateOf(false) }
    if (showStyle && paper?.free == true) {
        val style = com.xnotes.modules.Ruling(if (paper.spacingMm > 0) paper.pattern else com.xnotes.core.model.PagePattern.NONE,
            paper.spacingMm.takeIf { it > 0 } ?: 8, pane.state.paperColor(page), paper.ink, paper.margin, paper.stamp)
        val module = com.xnotes.modules.FreeModule
        TemplateCenter(com.xnotes.modules.Preset("自由笔记", module, style.json(module)), { showStyle = false },
            apply = { pane.setScrollPaper(page, com.xnotes.modules.Ruling.read(it.data).onSheet(paper)) })
    }
    var paperMenu by remember(page) { mutableStateOf(false) }
    Box {
        DocumentAction(XnotesIcons.alignLeft, if (paper?.free == true) "纸张与日期" else stringResource(R.string.gn_paper), paper != null) { paperMenu = true }
        DropdownMenu(expanded = paperMenu, onDismissRequest = { paperMenu = false }) {
            if (paper?.free == true) {
                MenuCaption("自由笔记")
                MenuItem("纸张样式与模板", XnotesIcons.alignLeft) {
                    paperMenu = false
                    showStyle = true
                }
                MenuItem(stringResource(R.string.gn_timestamp), if (paper.stamp) XnotesIcons.check else null) {
                    pane.setScrollPaper(page, paper.copy(stamp = !paper.stamp))
                }
                MenuItem(stringResource(R.string.gn_edit_date), XnotesIcons.clock) {
                    paperMenu = false
                    pane.editPaperTime(page)
                }
                MenuItem(stringResource(R.string.gn_top), XnotesIcons.arrowUp) {
                    paperMenu = false
                    pane.goToPage(pane.pageIndex)
                }
                return@DropdownMenu
            }
            if (paper == null) {
                MenuItem(stringResource(R.string.gn_make_scroll), XnotesIcons.alignLeft) {
                    // Existing text and drawings must keep their original coordinates.
                    pane.setScrollPaper(page, ScrollPaper(stamp = false))
                    pane.fitWidth()
                }
            } else {
                MenuCaption(stringResource(R.string.gn_guides))
                for ((spacing, label) in listOf(0 to R.string.gn_none, 6 to R.string.gn_narrow,
                    8 to R.string.gn_regular, 10 to R.string.gn_wide)) {
                    MenuItem(stringResource(label), if (paper.spacingMm == spacing) XnotesIcons.check else null) {
                        pane.setScrollPaper(page, paper.copy(spacingMm = spacing))
                    }
                }
                MenuDivider()
                MenuItem(stringResource(R.string.gn_margin), if (paper.margin) XnotesIcons.check else null) {
                    pane.setScrollPaper(page, paper.copy(margin = !paper.margin))
                }
                MenuItem(stringResource(R.string.gn_timestamp), if (paper.stamp) XnotesIcons.check else null) {
                    pane.setScrollPaper(page, paper.copy(stamp = !paper.stamp))
                }
                MenuItem(stringResource(R.string.gn_edit_date), XnotesIcons.clock) {
                    paperMenu = false
                    pane.editPaperTime(page)
                }
                MenuItem(stringResource(if (paper.free) R.string.gn_expand_xy else R.string.gn_extend_auto), if (paper.extend) XnotesIcons.check else null) {
                    pane.setScrollPaper(page, paper.copy(extend = !paper.extend))
                }
                MenuItem(stringResource(R.string.gn_extend), XnotesIcons.plus) {
                    paperMenu = false
                    pane.extendPaper(page)
                }
                MenuItem(stringResource(R.string.gn_top), XnotesIcons.arrowUp) {
                    paperMenu = false
                    pane.goToPage(pane.pageIndex)
                }
                MenuItem(stringResource(R.string.gn_restore), XnotesIcons.page) {
                    paperMenu = false
                    pane.setScrollPaper(page, null)
                }
            }
            MenuItem(stringResource(R.string.gn_duplicate_page), XnotesIcons.copy) {
                paperMenu = false
                pane.duplicatePages(listOf(pane.pageIndex))
            }
            MenuItem(stringResource(R.string.fit_width_short), XnotesIcons.swapSides) {
                paperMenu = false
                pane.fitWidth()
            }
        }
    }
}
