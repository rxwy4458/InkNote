package com.xnotes.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.xnotes.R
import com.xnotes.core.model.Page
import com.xnotes.core.model.PageDiscussion
import com.xnotes.core.model.PagePost
import com.xnotes.ui.icons.XnotesIcons
import com.xnotes.ui.theme.LocalPalette
import com.xnotes.ui.theme.toComposeColor
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
private fun PostField(value: String, hint: String, modifier: Modifier, lines: Int, change: (String) -> Unit) {
    val palette = LocalPalette.current
    val ink = palette.text.toComposeColor()
    val shape = RoundedCornerShape(9.dp)
    BasicTextField(
        value = value, onValueChange = change, singleLine = lines == 1, maxLines = lines,
        textStyle = TextStyle(color = ink, fontSize = 15.sp, lineHeight = 21.sp),
        cursorBrush = SolidColor(palette.accent.toComposeColor()),
        modifier = modifier.clip(shape).background(ink.copy(alpha = 0.045f))
            .border(1.dp, palette.border.toComposeColor(), shape).padding(horizontal = 12.dp, vertical = 10.dp),
        decorationBox = { inner ->
            Box {
                if (value.isEmpty()) Text(hint, color = palette.textDim.toComposeColor(), fontSize = 14.sp, maxLines = 1)
                inner()
            }
        },
    )
}

@Composable
private fun PostAction(label: Int, selected: Boolean = false, danger: Boolean = false, action: () -> Unit) {
    val p = LocalPalette.current
    val blue = if (p.isDark) Color(0xFF94C7FF) else Color(0xFF175EA5)
    val color = if (danger) p.danger.toComposeColor() else blue
    Text(stringResource(label), color = color, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
        modifier = Modifier.clip(RoundedCornerShape(7.dp))
            .background(if (selected) color.copy(alpha = 0.14f) else Color.Transparent)
            .clickable(onClick = action).padding(horizontal = 9.dp, vertical = 9.dp))
}

@Composable
internal fun PageDiscussionDialog(editor: Editor, page: Page, posts: List<PagePost>, dismiss: () -> Unit) {
    val palette = LocalPalette.current
    val secondary = palette.textDim.toComposeColor()
    var query by remember { mutableStateOf("") }
    var openOnly by remember { mutableStateOf(false) }
    var reply by remember { mutableStateOf<PagePost?>(null) }
    var edit by remember { mutableStateOf<PagePost?>(null) }
    var remove by remember { mutableStateOf<String?>(null) }
    var draft by remember { mutableStateOf("") }
    var confirmClose by remember { mutableStateOf(false) }
    val list = rememberLazyListState()
    var reveal by remember { mutableStateOf<String?>(null) }
    var folded by remember { mutableStateOf(emptySet<String>()) }
    val replies = remember(posts) { posts.groupingBy { it.parent }.eachCount() }
    val rows = remember(posts, query, openOnly, folded) {
        PageDiscussion.rows(posts, query, openOnly, if (query.isBlank()) folded else emptySet())
    }
    val date = remember { SimpleDateFormat("MM/dd  HH:mm", Locale.getDefault()) }
    val close = { if (draft.isBlank()) dismiss() else confirmClose = true }
    fun replace(p: PagePost) = editor.updatePosts(page, posts.map { if (it.id == p.id) p else it })
    fun clear() {
        edit = null
        reply = null
        draft = ""
        confirmClose = false
    }
    LaunchedEffect(rows, reveal) {
        val id = reveal ?: return@LaunchedEffect
        val index = rows.indexOfFirst { it.post.id == id }
        if (index >= 0) {
            list.scrollToItem(index)
            reveal = null
        }
    }
    Dialog(onDismissRequest = close, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.imePadding().padding(12.dp).widthIn(max = 560.dp).fillMaxWidth().heightIn(max = 660.dp)
            .fillMaxHeight(0.94f).clip(RoundedCornerShape(16.dp)).background(palette.panel.toComposeColor())) {
            Row(Modifier.fillMaxWidth().background(Color(0xFF185391)).padding(start = 16.dp, end = 3.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.gn_post_title, editor.pageIndex + 1, posts.size),
                    color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 16.sp,
                    modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                DocumentAction(XnotesIcons.close, stringResource(R.string.gn_done), onClick = close)
            }
            Row(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                PostField(query, stringResource(R.string.gn_search_posts), Modifier.weight(1f), 1) { query = it }
                Spacer(Modifier.width(4.dp))
                PostAction(R.string.gn_unresolved, openOnly) { openOnly = !openOnly }
            }
            if (rows.isEmpty()) {
                Box(Modifier.weight(1f).fillMaxWidth().padding(20.dp), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(XnotesIcons.discussion, null, tint = secondary, modifier = Modifier.size(34.dp))
                        Spacer(Modifier.height(10.dp))
                        Text(stringResource(if (posts.isEmpty()) R.string.gn_no_posts else R.string.gn_no_match),
                            color = secondary, fontSize = 14.sp)
                    }
                }
            } else {
                LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, contentPadding = PaddingValues(12.dp, 2.dp)) {
                    items(rows, key = { it.post.id }) { row ->
                        val p = row.post
                        val root = p.parent == null
                        Row(Modifier.fillMaxWidth().padding(start = (row.depth.coerceAtMost(4) * 14).dp, bottom = 6.dp)
                            .height(IntrinsicSize.Min)) {
                            Box(Modifier.width(3.dp).fillMaxHeight().background(when {
                                p.resolved -> Color(0xFF4EAD86)
                                p.pinned -> Color(0xFFE5AB41)
                                root -> Color(0xFF468AD0)
                                else -> palette.border.toComposeColor()
                            }))
                            Column(Modifier.weight(1f).padding(start = 9.dp, top = 4.dp)) {
                                val marker = when {
                                    p.resolved -> stringResource(R.string.gn_resolved)
                                    p.pinned -> stringResource(R.string.gn_pinned)
                                    root -> stringResource(R.string.gn_post)
                                    else -> stringResource(R.string.gn_reply)
                                }
                                Text(marker + "    " + date.format(Date(p.created)), color = secondary, fontSize = 12.sp)
                                SelectionContainer {
                                    PostText(p.body, palette.text, Modifier.padding(top = 4.dp))
                                }
                                if (replies.containsKey(p.id) && query.isBlank()) {
                                    PostAction(if (p.id in folded) R.string.gn_show_replies else R.string.gn_hide_replies) {
                                        folded = if (p.id in folded) folded - p.id else folded + p.id
                                    }
                                }
                                if (!editor.readOnly) Row(Modifier.horizontalScroll(rememberScrollState())) {
                                    if (remove == p.id) {
                                        PostAction(R.string.cancel) { remove = null }
                                        PostAction(R.string.gn_delete_branch, danger = true) {
                                            val kept = PageDiscussion.remove(posts, p.id)
                                            if (edit != null && kept.none { it.id == edit?.id }) clear()
                                            if (reply != null && kept.none { it.id == reply?.id }) reply = null
                                            editor.updatePosts(page, kept)
                                            remove = null
                                        }
                                    } else {
                                        if (edit == null) PostAction(R.string.gn_reply, reply?.id == p.id) { reply = p }
                                        if (draft.isBlank() && edit == null) PostAction(R.string.gn_edit_post) {
                                            reply = null
                                            edit = p
                                            draft = p.body
                                        }
                                        if (root) {
                                            PostAction(if (p.pinned) R.string.gn_unpin else R.string.gn_pin) { replace(p.copy(pinned = !p.pinned)) }
                                            PostAction(if (p.resolved) R.string.gn_reopen else R.string.gn_resolve) {
                                                replace(p.copy(resolved = !p.resolved))
                                            }
                                        }
                                        PostAction(R.string.delete, danger = true) { remove = p.id }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (!editor.readOnly) {
                Box(Modifier.fillMaxWidth().height(1.dp).background(palette.border.toComposeColor()))
                if (confirmClose) {
                    Row(Modifier.padding(horizontal = 10.dp)) {
                        PostAction(R.string.cancel) { confirmClose = false }
                        PostAction(R.string.gn_discard, danger = true) { dismiss() }
                    }
                } else if (reply != null || edit != null) {
                    Row(Modifier.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(stringResource(if (edit != null) R.string.gn_edit_post else R.string.gn_reply) + "  " +
                            (edit ?: reply)?.body.orEmpty(), color = secondary, fontSize = 13.sp, maxLines = 1,
                            overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                        PostAction(R.string.cancel) { if (edit == null) reply = null else clear() }
                    }
                }
                Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    PostField(draft, stringResource(R.string.gn_composer), Modifier.weight(1f), 4) { draft = it }
                    Spacer(Modifier.width(6.dp))
                    val enabled = draft.isNotBlank()
                    Text(stringResource(if (edit != null) R.string.save else if (reply != null) R.string.gn_reply else R.string.gn_publish),
                        color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clip(RoundedCornerShape(9.dp))
                            .background(if (enabled) Color(0xFF18599D) else Color(0xFF829AB4))
                            .clickable(enabled = enabled) {
                                val old = edit
                                val next = old?.copy(body = draft.trim()) ?: PagePost(draft.trim(), reply?.id)
                                if (old != null) replace(next) else editor.updatePosts(page, posts + next)
                                query = ""
                                openOnly = false
                                folded = emptySet()
                                reveal = next.id
                                clear()
                            }.padding(horizontal = 14.dp, vertical = 11.dp))
                }
            }
        }
    }
}
