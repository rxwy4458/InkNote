package com.xnotes.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.xnotes.core.model.*
import com.xnotes.platform.AndroidRasterSurface
import com.xnotes.ui.icons.XnotesIcons
import com.xnotes.ui.theme.LocalPalette
import com.xnotes.ui.theme.toComposeColor
import kotlinx.coroutines.delay
import kotlin.math.abs
import kotlin.math.floor

@Composable
internal fun MatrixRails(editor: Editor) {
    val version = editor.contentVersion
    val page = editor.pageAt(editor.pageIndex) ?: return
    val grid = page.matrix ?: return
    if (editor.readOnly) return
    key(page) {
        var notice by remember { mutableStateOf("") }
        LaunchedEffect(notice) { if (notice.isNotEmpty()) { delay(1100); notice = "" } }
        BoxWithConstraints(Modifier.fillMaxSize().padding(9.dp)) {
            val width = maxWidth.value
            val height = maxHeight.value
            @Composable
            fun axis(horizontal: Boolean, modifier: Modifier, length: Float) {
                val size = ((length - 8f) / 4).coerceIn(24f, 40f)
                val limit = ((length - 8f) / size).toInt().minus(3).coerceIn(1, 8)
                MatrixStrip(editor, page, grid, version, horizontal, modifier, limit, size) {
                    notice = it
                }
            }
            axis(true, Modifier.align(Alignment.BottomStart), width - 52f)
            axis(false, Modifier.align(Alignment.CenterEnd), height - 62f)
            if (notice.isNotBlank()) Text(notice, color = Color.White, fontSize = 12.sp,
                maxLines = 1, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 58.dp, start = 8.dp, end = 8.dp)
                    .clip(RoundedCornerShape(15.dp)).background(Color(0xDC19314C)).padding(horizontal = 14.dp, vertical = 6.dp))
        }
    }
}

@Composable
private fun MatrixStrip(editor: Editor, page: Page, grid: MatrixGrid, revision: Int, horizontal: Boolean,
    modifier: Modifier, limit: Int, side: Float, notify: (String) -> Unit) {
    val palette = LocalPalette.current
    val color = if (palette.isDark) Color(0xFF8BBEFF) else Color(0xFF1467CF)
    val bg = if (palette.isDark) Color(0xFF20344C) else Color.White
    val shape = RoundedCornerShape(15.dp)
    val shell = modifier.shadow(5.dp, shape).clip(shape).background(bg)
        .border(1.dp, palette.border.toComposeColor().copy(alpha = .45f), shape).padding(4.dp)
    val count = if (horizontal) grid.templates.size else grid.template.layers.size
    val active = if (horizontal) grid.active else grid.template.active
    val title = if (horizontal) grid.template.title else grid.layer.title
    var menu by remember { mutableStateOf(false) }
    var rename by remember { mutableStateOf(false) }
    var first by remember { mutableIntStateOf(0) }
    val start = first.coerceIn(maxOf(0, active-limit+1), minOf(active, maxOf(0,count-limit)))
    val label = if (horizontal) "模板" else "图层"
    fun pick(index: Int, gesture: Any) {
        val m = page.matrix ?: return
        if (horizontal && index !in m.templates.indices || !horizontal && index !in m.template.layers.indices) return
        if (index < first) first = index
        if (index >= first + limit) first = index-limit+1
        if ((if (horizontal) m.active else m.template.active) != index) {
            editor.matrixEdit(page, gesture) { if (horizontal) it.template(index) else it.layer(index) }
        }
        val live = page.matrix ?: return
        notify(live.template.title + "  ·  " + live.layer.title)
    }
    fun pin() {
        editor.matrixEdit(page) { it.pin() }
        notify(if (page.matrix?.layer?.pinned == true) "底稿常驻显示" else "已取消常驻")
    }

    @Composable
    fun controls() {
        @Composable
        fun action(icon: ImageVector, text: String, go: () -> Unit) {
            Box(Modifier.size(side.dp).clip(RoundedCornerShape(9.dp)).clickable(onClick = go),
                contentAlignment = Alignment.Center) {
                Icon(icon, text, tint = color, modifier = Modifier.size(19.dp))
            }
        }
        val currentStart by rememberUpdatedState(start)
        val track = Modifier.pointerInput(horizontal, count, limit, side) {
            val step = side.dp.toPx()
            var lastTap = 0L
            var lastIndex = -1
            awaitEachGesture {
                val down = awaitFirstDown()
                down.consume()
                val gesture = Any()
                val origin = if (horizontal) down.position.x else down.position.y
                val base = currentStart
                val initial = (base + floor(origin / step).toInt()).coerceIn(0, count-1)
                var index = initial
                var dragged = false
                pick(index, gesture)
                while (true) {
                    val event = awaitPointerEvent()
                    val point = event.changes.firstOrNull { it.id == down.id } ?: break
                    val pos = if (horizontal) point.position.x else point.position.y
                    point.consume()
                    if (abs(pos-origin) > 5.dp.toPx()) dragged = true
                    if (dragged) {
                        val next = (currentStart + floor(pos / step).toInt()).coerceIn(0, count-1)
                        if (next != index) { index = next; pick(index, gesture) }
                    }
                    if (!point.pressed) {
                        if (!dragged && point.uptimeMillis - down.uptimeMillis < 360) {
                            if (lastIndex == initial && point.uptimeMillis - lastTap < 400) {
                                if (horizontal) rename = true else pin()
                                lastIndex = -1
                            } else { lastIndex = initial; lastTap = point.uptimeMillis }
                        } else lastIndex = -1
                        break
                    }
                }
            }
        }

        @Composable
        fun cells() {
            for (i in start until minOf(count,start+limit)) {
                val t = if (horizontal) grid.templates[i] else grid.template
                val k = if (horizontal) t.active else i
                val layer = t.layers[k]
                val name = if (horizontal) t.title else layer.title
                val pinned = !horizontal && layer.pinned
                val frame = if (i == active) color else if (pinned) Color(0xFFCB8A18) else Color(0xFFBCC9DA)
                val thumb = remember(revision, grid, i, horizontal) {
                    val items = if (horizontal) t.layers.flatMapIndexed { ndx, l ->
                        if (ndx != k && !l.pinned) emptyList() else if (t === grid.template && ndx == k) page.items else l.ink
                    } else if (k == t.active) page.items else layer.ink
                    if (items.isEmpty()) null else {
                        val surface = AndroidRasterSurface.create(84,84)
                        val r = surface.renderer()
                        val scale = minOf(82.0/page.width, 82.0/page.height)
                        r.translate((84-page.width*scale)/2, (84-page.height*scale)/2)
                        r.scale(scale,scale)
                        items.forEach { it.paint(r) }
                        surface.bitmap.asImageBitmap()
                    }
                }
                Box(Modifier.size(side.dp).semantics {
                    contentDescription = name + if (pinned) "，常驻" else ""
                    selected = active == i
                    onClick { pick(i, Any()); true }
                }) {
                    Box(Modifier.fillMaxSize().padding(3.dp).clip(RoundedCornerShape(6.dp))
                        .background(if (i == active) Color(0xFFF0F7FF) else Color.White)
                        .border(if (i == active) 2.dp else 1.dp, frame, RoundedCornerShape(6.dp))) {
                        if (thumb != null) Image(thumb, null, Modifier.fillMaxSize().padding(2.dp))
                        Text((i + 1).toString(), color = if (i == active) Color.White else Color(0xFF455D78),
                            fontSize = 9.sp, lineHeight = 11.sp, fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.align(Alignment.BottomStart).background(
                                if (i == active) Color(0xFF176FD2) else Color(0xFFE8EFF6), RoundedCornerShape(4.dp))
                                .padding(horizontal = 3.dp, vertical = 1.dp))
                    }
                    if (pinned) Icon(XnotesIcons.lock, null, Modifier.align(Alignment.TopEnd).size(15.dp)
                        .background(Color(0xFFFFCA56), CircleShape).padding(2.dp), Color(0xFF593B00))
                }
            }
        }
        if (horizontal) Row(track) { cells() } else Column(track) { cells() }
        action(XnotesIcons.plus, "新建" + label) {
            editor.matrixEdit(page) { if (horizontal) it.addTemplate() else it.addLayer() }
        }
        if (horizontal) action(XnotesIcons.copy, "分叉模板") {
            editor.forkMatrix(page)
            notify("已复制常驻层并新建草稿")
        } else action(XnotesIcons.arrowDown,"合并至常驻层") {
            if (grid.layer.pinned) notify("请选择草稿层")
            else if (grid.template.layers.none { it.pinned }) pin()
            else { editor.matrixEdit(page) { it.merge() }; notify("已合并，可撤销") }
        }
        Box {
            action(XnotesIcons.more, label + "操作") { menu = true }
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }, containerColor = bg) {
                Text(title, color = color, fontWeight = FontWeight.SemiBold, fontSize = 14.sp,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
                @Composable fun option(text: String, enabled: Boolean = true, run: () -> Unit) {
                    DropdownMenuItem(text = { Text(text, fontSize = 15.sp) }, enabled = enabled, onClick = { menu = false; run() })
                }
                if (!horizontal) option(if (grid.layer.pinned) "取消常驻" else "锁定为常驻层") { pin() }
                option("重命名") { rename = true }
                option(if (horizontal) "左移" else "上移", active > 0) { editor.matrixEdit(page) { it.move(horizontal,-1) } }
                option(if (horizontal) "右移" else "下移", active < count-1) { editor.matrixEdit(page) { it.move(horizontal,1) } }
                option("删除" + label, count > 1) {
                    editor.matrixEdit(page) { if (horizontal) it.removeTemplate() else it.removeLayer() }
                    notify("已删除，可撤销")
                }
            }
        }
    }
    if (horizontal) Row(shell, verticalAlignment = Alignment.CenterVertically) { controls() }
    else Column(shell, horizontalAlignment = Alignment.CenterHorizontally) { controls() }
    if (rename) {
        var value by remember { mutableStateOf(title) }
        AlertDialog(onDismissRequest = { rename = false }, title = { Text("重命名" + label) },
            text = { OutlinedTextField(value, { value = it.take(40) }, singleLine = true) },
            confirmButton = { TextButton(enabled = value.isNotBlank(), onClick = {
                editor.matrixEdit(page) { it.rename(horizontal, value.trim()) }; rename = false
            }) { Text("保存") } }, dismissButton = { TextButton(onClick = { rename = false }) { Text("取消") } })
    }
}
