package com.xnotes.ui

import android.content.Context
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.xnotes.core.model.*
import com.xnotes.modules.*
import com.xnotes.ui.theme.LocalPalette
import com.xnotes.ui.theme.toComposeColor
import kotlinx.coroutines.*
import org.json.JSONObject
import java.util.UUID
import kotlin.math.roundToInt

private val InkBlue = Color(0xff19579c)
private val PaperCorner = RoundedCornerShape(7.dp)

@Composable
private fun Link(label: String, primary: Boolean = false, action: () -> Unit) {
    val palette = LocalPalette.current
    Text(label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold,
        color = if (primary) Color.White else palette.accent.toComposeColor(),
        modifier = Modifier.clip(PaperCorner).background(if (primary) InkBlue else Color.Transparent)
            .clickable(onClick = action).padding(horizontal = 10.dp, vertical = 10.dp))
}

@Composable
private fun Field(value: String, placeholder: String, lines: Int = 1, change: (String) -> Unit) {
    val p = LocalPalette.current
    BasicTextField(value, change, singleLine = lines == 1, maxLines = lines,
        textStyle = TextStyle(color = p.text.toComposeColor(), fontSize = 16.sp),
        cursorBrush = SolidColor(p.accent.toComposeColor()),
        modifier = Modifier.fillMaxWidth().border(1.dp, p.border.toComposeColor(), PaperCorner).padding(11.dp),
        decorationBox = { field -> Box {
            if (value.isEmpty()) Text(placeholder, color = p.textDim.toComposeColor(), fontSize = 14.sp)
            field()
        } })
}

@Composable
private fun Swatches(selected: Rgba, paper: Boolean, change: (Rgba) -> Unit) {
    val colors = if (paper) listOf(0xffffff,0xfffaeb,0xf0f7ff,0xeff8ed,0xfceef1,0x263447,0x171d27)
        else listOf(0x9ac6ec,0xa6afba,0x6885b4,0x679786,0xd7909e,0x52657a,0xe2edf7)
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(9.dp)) {
        for (c in colors) {
            val color = Rgba.fromArgb(c or 0xff000000.toInt())
            val on = selected.copy(a = 255) == color
            Box(Modifier.size(32.dp).clip(PaperCorner).background(color.toComposeColor())
                .border(if (on) 2.dp else 1.dp, if (on) Color(0xff3288ec) else Color(0x40667485), PaperCorner)
                .clickable { change(color) }, contentAlignment = Alignment.Center) {
                if (on) Text("✓", color = if (color.luminance() > .55) InkBlue else Color.White)
            }
        }
    }
}

@Composable
internal fun RulingControls(module: TemplateModule, r: Ruling, change: (Ruling) -> Unit) {
    PanelCaption("纸张纹理")
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (kind in PagePattern.entries) {
            PatternCard(kind, r.asBackground(150), r.pattern == kind, Modifier.weight(1f)) { change(r.copy(pattern = kind)) }
        }
    }
    if (r.pattern != PagePattern.NONE) {
        Spacer(Modifier.height(12.dp))
        PanelSlider("间距", "${r.spacingMm} mm", r.spacingMm.toFloat(), 3f..32f) { change(r.copy(spacingMm = it.roundToInt())) }
        PanelCaption("基准线颜色")
        Swatches(r.ink, false) { change(r.copy(ink = it)) }
    }
    Spacer(Modifier.height(12.dp))
    PanelCaption("纸张颜色")
    Swatches(r.paper, true) { change(r.copy(paper = it)) }
    if (module != A4Module) PanelCheck("红色页边线", r.margin) { change(r.copy(margin = it)) }
}

@Composable
internal fun TemplateLink(seed: Preset, apply: ((Preset) -> Unit)? = null) {
    var open by remember { mutableStateOf(false) }
    Link("模板库  ·  导入与导出") { open = true }
    if (open) TemplateCenter(seed, { open = false }, apply = apply)
}

@Composable
internal fun TemplateCenter(
    seed: Preset? = null, close: () -> Unit,
    create: (suspend (Preset, String) -> Unit)? = null,
    apply: ((Preset) -> Unit)? = null,
) {
    val context = LocalContext.current
    val store = remember { context.getSharedPreferences("template-shelf-v1", Context.MODE_PRIVATE) }
    val scope = rememberCoroutineScope()
    var revision by remember { mutableIntStateOf(0) }
    val saved = remember(revision) { store.all.mapNotNull { (id, raw) ->
        runCatching { id to Preset.decode(raw as String) }.getOrNull()
    }.sortedBy { it.second.name } }
    var chosen by remember { mutableStateOf(seed ?: Preset("横线笔记", A4Module, A4Module.defaults)) }
    var selectedId by remember { mutableStateOf<String?>(null) }
    var msg by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var output by remember { mutableStateOf("") }
    val module = chosen.module
    fun select(p: Preset, key: String? = null) {
        chosen = p
        selectedId = key
        msg = ""
    }
    fun task(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        scope.launch {
            try { block() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { msg = e.message?.take(110) ?: "操作失败" }
            finally { busy = false }
        }
    }
    suspend fun save(p: Preset) {
        val content = p.encode()
        val key = UUID.randomUUID().toString()
        check(withContext(Dispatchers.IO) { store.edit().putString(key, content).commit() })
        revision++
        select(p, key)
        msg = "已保存到模板库"
    }
    val importer = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) task {
            val p = withContext(Dispatchers.IO) {
                requireNotNull(context.contentResolver.openInputStream(uri)).use { stream ->
                    val bytes = ByteArray(Preset.LIMIT + 1)
                    var size = 0
                    while (size < bytes.size) {
                        val n = stream.read(bytes, size, bytes.size - size)
                        if (n <= 0) break
                        size += n
                    }
                    require(size <= Preset.LIMIT) { "模板不能超过 64 KB" }
                    Preset.decode(String(bytes, 0, size, Charsets.UTF_8))
                }
            }
            require(seed == null || p.module == seed.module) { "请从文档库导入「${p.module.title}」模板" }
            save(p)
        }
    }
    val exporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        if (uri != null) task {
            withContext(Dispatchers.IO) {
                requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).bufferedWriter().use { it.write(output) }
            }
            msg = "模板已导出"
        }
    }
    val palette = LocalPalette.current
    val fg = palette.text.toComposeColor()
    Dialog(onDismissRequest = { if (!busy) close() }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.imePadding().padding(12.dp).widthIn(max = 570.dp).fillMaxWidth().fillMaxHeight(.92f)
            .clip(RoundedCornerShape(15.dp)).background(palette.panel.toComposeColor())) {
            Row(Modifier.fillMaxWidth().background(InkBlue).padding(horizontal = 16.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Text("模板库", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 19.sp, modifier = Modifier.weight(1f))
                Text("导入文件", color = Color.White, modifier = Modifier.clickable(!busy) { importer.launch(arrayOf("*/*")) }.padding(5.dp))
                Text("关闭", color = Color.White, modifier = Modifier.clickable(!busy) { close() }.padding(5.dp))
            }
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (seed == null) {
                    Row(Modifier.horizontalScroll(rememberScrollState())) {
                        for (m in Preset.modules.values) Link(m.title, m == module) { select(Preset(m.title, m, m.defaults)) }
                    }
                } else Text(module.title, color = fg, fontWeight = FontWeight.Bold)
                Row(Modifier.horizontalScroll(rememberScrollState())) {
                    Link(if (seed == null || module == PostModule) "内置默认" else "当前样式", selectedId == null) {
                        select(seed ?: Preset(module.title, module, module.defaults))
                    }
                    for ((id, p) in saved) if (p.module == module) Link(p.name, selectedId == id) { select(p, id) }
                }
                Field(chosen.name, "模板名称") { chosen = chosen.copy(name = it.take(64)) }
                if (module == PostModule) {
                    val data = chosen.data
                    PanelCaption("评论顺序")
                    Row {
                        for ((k,v) in listOf("top" to "热门", "newest" to "最新")) Link(v, data.word("order") == k) {
                            chosen = chosen.copy(data = JSONObject(data.toString()).put("order", k))
                        }
                    }
                    Field(data.word("starter"), "新主帖提纲，可用 Markdown 和公式", 10) {
                        chosen = chosen.copy(data = JSONObject(data.toString()).put("starter", it.take(8000)))
                    }
                    Text("只保存提纲和排序。新建后提纲出现在草稿中。", color = fg, fontSize = 13.sp)
                } else if (module == FreeModule || module == PlaneModule || module == A4Module) {
                    val style = Ruling.read(chosen.data)
                    RulingControls(module, style) { chosen = chosen.copy(data = it.json(module)) }
                    if (module == FreeModule) PanelCheck("新建时显示日期和时间", style.stamp) {
                        chosen = chosen.copy(data = style.copy(stamp = it).json(module))
                    }
                } else {
                    Text(chosen.data.toString(2), color = fg)
                }
                Row(Modifier.horizontalScroll(rememberScrollState())) {
                    Link("另存模板") { val copy = chosen; task { save(copy) } }
                    Link("导出 .gnxt") { task {
                        output = chosen.encode()
                        exporter.launch(chosen.name.replace(Regex("[^一-龥a-zA-Z0-9 _-]"), "_") + ".gnxt")
                    } }
                    selectedId?.let { id -> Link("移出模板库") {
                        task {
                            check(withContext(Dispatchers.IO) { store.edit().remove(id).commit() })
                            revision++
                            selectedId = null
                            msg = "已移出，可点另存恢复"
                        }
                    } }
                }
            }
            Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(if (busy) "处理中…" else msg.ifEmpty { "模板不包含原笔记内容" },
                    color = fg, fontSize = 12.sp, modifier = Modifier.weight(1f))
                if (create != null) Link("用模板新建", true) { task {
                    chosen.encode()
                    val safe = chosen.name.trim().replace(Regex("[\\\\/:*?\u0022<>|]"), "_")
                    create(chosen, safe)
                } }
                if (apply != null && seed != null) Link("应用样式", true) { task {
                    require(chosen.module == seed.module)
                    apply(Preset.decode(chosen.encode()))
                    close()
                } }
            }
        }
    }
}
