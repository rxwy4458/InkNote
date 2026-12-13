package com.xnotes.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.xnotes.R
import com.xnotes.ui.icons.XnotesIcons

@Composable
internal fun DocumentAction(
    icon: ImageVector, label: String, selected: Boolean = false, enabled: Boolean = true, onClick: () -> Unit,
) {
    Tooltip(label) {
        Box(
            Modifier.size(STRIP_H).clip(RoundedCornerShape(9.dp))
                .background(if (selected) Color.White.copy(alpha = 0.20f) else Color.Transparent)
                .clickable(enabled = enabled, role = Role.Button, onClick = onClick),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, label, tint = Color.White.copy(alpha = if (enabled) 1f else 0.45f), modifier = Modifier.size(21.dp))
        }
    }
}

/** Resolve the current page when the action is performed, including after a change of focus in split view. */
@Composable
internal fun DocumentActions(pane: Editor, wide: Boolean) {
    if (pane.canvasOpen || !pane.noteOpen || pane.studyDocument != null) return
    val page = pane.pageIndex
    val marked = remember(pane, pane.bookmarkVersion, page, pane.state.document) {
        pane.bookmarks.any { it.page == page }
    }
    val bookmarkIcon = if (marked) XnotesIcons.bookmarkFilled else XnotesIcons.bookmark
    val bookmarkLabel = stringResource(if (marked) R.string.gn_remove_bookmark else R.string.add_bookmark)
    val modeIcon = if (pane.readOnly) XnotesIcons.edit else XnotesIcons.bookOpen
    val modeLabel = stringResource(if (pane.readOnly) R.string.gn_edit else R.string.read_only)
    val canRead = pane.readOnly || pane.canReadOnly
    if (wide) {
        if (!pane.hasPdf) DocumentAction(XnotesIcons.textSelect, "选取文字") { pane.selectDocumentText() }
        if (!pane.readOnly) DocumentAction(XnotesIcons.copy, "粘贴文字") { pane.pasteDocumentText() }
        DocumentAction(XnotesIcons.sidebar, stringResource(R.string.side_panel), pane.sidebarVisible) { pane.toggleSidebar() }
        DocumentAction(XnotesIcons.search, stringResource(R.string.search), pane.searchOpen) { pane.toggleSearch() }
        DocumentAction(modeIcon, modeLabel, pane.readOnly, canRead) { pane.toggleReadOnly() }
        DocumentAction(bookmarkIcon, bookmarkLabel, marked, page in 0 until pane.pageCount) { pane.toggleBookmark(pane.pageIndex) }
        if (!pane.readOnly) DocumentAction(XnotesIcons.page, stringResource(R.string.add_page)) { pane.addPage() }
    } else {
        var expandedMenu by remember(pane) { mutableStateOf(false) }
        Box {
            DocumentAction(XnotesIcons.pages, stringResource(R.string.gn_document_actions), expandedMenu) { expandedMenu = true }
            DropdownMenu(expanded = expandedMenu, onDismissRequest = { expandedMenu = false }) {
                if (!pane.hasPdf) MenuItem("选取文字", XnotesIcons.textSelect) { expandedMenu = false; pane.selectDocumentText() }
                if (!pane.readOnly) MenuItem("粘贴文字", XnotesIcons.copy) { expandedMenu = false; pane.pasteDocumentText() }
                MenuItem(stringResource(R.string.side_panel), XnotesIcons.sidebar) { expandedMenu = false; pane.toggleSidebar() }
                MenuItem(stringResource(R.string.search), XnotesIcons.search) { expandedMenu = false; pane.toggleSearch() }
                MenuItem(modeLabel, modeIcon, enabled = canRead) { expandedMenu = false; pane.toggleReadOnly() }
                MenuItem(bookmarkLabel, bookmarkIcon, enabled = page in 0 until pane.pageCount) {
                    expandedMenu = false
                    pane.toggleBookmark(pane.pageIndex)
                }
                if (!pane.readOnly) MenuItem(stringResource(R.string.add_page), XnotesIcons.page) { expandedMenu = false; pane.addPage() }
            }
        }
    }
}
