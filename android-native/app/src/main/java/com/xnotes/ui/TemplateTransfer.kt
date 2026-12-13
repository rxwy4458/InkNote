package com.xnotes.ui

import android.content.Context
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.xnotes.modules.*
import com.xnotes.ui.theme.LocalPalette
import com.xnotes.ui.theme.toComposeColor
import kotlinx.coroutines.*
import java.util.UUID

@Composable
internal fun TemplateSettingsRow() {
    var open by remember { mutableStateOf(false) }
    val p = LocalPalette.current
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(p.surface.toComposeColor())
        .clickable { open = true }.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
        Text("模板管理", color = p.text.toComposeColor(), fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
        Text("导入与导出  ›", color = p.accent.toComposeColor(), fontSize = 15.sp)
    }
    if (open) TemplateTransfer { open = false }
}

@Composable
private fun TemplateTransfer(close: () -> Unit) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val store = remember { context.getSharedPreferences("template-shelf-v1", Context.MODE_PRIVATE) }
    val scope = rememberCoroutineScope()
    val p = LocalPalette.current
    var importing by remember { mutableStateOf(true) }
    var incoming by remember { mutableStateOf(emptyList<Preset>()) }
    var selection by remember { mutableStateOf(emptySet<Int>()) }
    var status by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var version by remember { mutableIntStateOf(0) }
    var payload by remember { mutableStateOf("") }
    val local = remember(version) {
        Preset.modules.values.map { Preset(it.title,it,it.defaults) } +
            store.all.values.mapNotNull { runCatching { Preset.decode(it as String) }.getOrNull() }.sortedBy { it.name }
    }
    val rows = if (importing) incoming else local
    val checked = rows.filterIndexed { i,_ -> i in selection }
    fun task(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        scope.launch {
            try { block() } catch (e: CancellationException) { throw e }
            catch (e: Exception) { status = e.message?.take(90) ?: "操作失败" }
            finally { busy = false }
        }
    }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { files ->
        if (files.isNotEmpty()) task {
            incoming = emptyList()
            selection = emptySet()
            val parsed = withContext(Dispatchers.IO) {
                require(files.size <= TemplatePack.MAX) { "最多选择 100 个文件" }
                val result = mutableListOf<Preset>()
                for (uri in files) {
                    requireNotNull(context.contentResolver.openInputStream(uri)).use { stream ->
                        val bytes = ByteArray(TemplatePack.LIMIT + 1)
                        var n = 0
                        while (n < bytes.size) {
                            val count = stream.read(bytes, n, bytes.size - n)
                            if (count <= 0) break
                            n += count
                        }
                        require(n <= TemplatePack.LIMIT) { "文件超过 4 MB" }
                        result.addAll(TemplatePack.read(String(bytes,0,n,Charsets.UTF_8)))
                        require(result.size <= TemplatePack.MAX) { "最多选择 100 个模板" }
                    }
                }
                result
            }
            incoming = parsed
            status = "请勾选要导入的模板"
        }
    }
    val writer = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        if (uri != null && payload.isNotEmpty()) task {
            withContext(Dispatchers.IO) {
                requireNotNull(context.contentResolver.openOutputStream(uri,"wt")).bufferedWriter().use { it.write(payload) }
            }
            status = "已导出所选模板"
            payload = ""
        } else if (uri != null) status = "请重新选择模板并导出"
    }
    Dialog(onDismissRequest = { if (!busy) close() }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.padding(16.dp).widthIn(max = 540.dp).fillMaxWidth().fillMaxHeight(.8f)
            .clip(RoundedCornerShape(20.dp)).background(p.panel.toComposeColor()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("模板管理", fontSize = 21.sp, fontWeight = FontWeight.Bold, color = p.text.toComposeColor(), modifier = Modifier.weight(1f))
                TemplateAction("完成") { if (!busy) close() }
            }
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(9.dp)).background(p.surfaceHi.toComposeColor()).padding(3.dp)) {
                for (mode in listOf(true,false)) Box(Modifier.weight(1f).clip(RoundedCornerShape(7.dp))
                    .background(if (mode == importing) p.panel.toComposeColor() else Color.Transparent)
                    .clickable(!busy) { importing=mode; selection=emptySet(); status="" }.padding(9.dp), contentAlignment = Alignment.Center) {
                    Text(if (mode) "导入" else "导出", color = p.text.toComposeColor(), fontWeight = FontWeight.SemiBold)
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (importing) TemplateAction("选取文件") { if (!busy) picker.launch(arrayOf("*/*")) }
                Spacer(Modifier.weight(1f))
                if (rows.isNotEmpty()) TemplateAction(if (selection.size == rows.size) "取消全选" else "全选") {
                    if (!busy) selection = if (selection.size == rows.size) emptySet() else rows.indices.toSet()
                }
            }
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())) {
                if (rows.isEmpty()) Text("可多选 .gnxt 模板或 .gnxtpack 模板包，勾选后再导入。",color=p.textDim.toComposeColor())
                rows.forEachIndexed { i, item ->
                    val on = i in selection
                    Row(Modifier.fillMaxWidth().clickable(!busy) { selection = if (on) selection - i else selection + i }
                        .padding(vertical = 12.dp),verticalAlignment=Alignment.CenterVertically) {
                        Text(if (on) "✓" else "○",color=p.accent.toComposeColor(),fontSize=21.sp,modifier=Modifier.width(32.dp))
                        Column(Modifier.weight(1f)) {
                            Text(item.name, color=p.text.toComposeColor(),fontWeight=FontWeight.Medium)
                            Text(item.module.title + if (!importing && i < Preset.modules.size) " · 内置" else "",color=p.textDim.toComposeColor(),fontSize=12.sp)
                        }
                    }
                    Spacer(Modifier.fillMaxWidth().height(1.dp).background(p.border.toComposeColor()))
                }
            }
            Text(if (busy) "处理中…" else status.ifBlank { "仅包含样式或提纲，不包含笔记正文" },color=p.textDim.toComposeColor(),fontSize=13.sp)
            Row(verticalAlignment=Alignment.CenterVertically) {
                Text("已选 ${checked.size} 项",color=p.text.toComposeColor(),modifier=Modifier.weight(1f))
                TemplateAction(if (importing) "导入所选" else "导出所选",true) { task {
                    require(checked.size in 1..TemplatePack.MAX) { "请选择 1 到 100 个模板" }
                    if (importing) {
                        withContext(Dispatchers.IO) {
                            val edit = store.edit()
                            checked.forEach { edit.putString(UUID.randomUUID().toString(),it.encode()) }
                            check(edit.commit())
                        }
                        version++
                        status="已导入 ${checked.size} 个模板"
                        selection=emptySet()
                        incoming=emptyList()
                    } else {
                        payload = TemplatePack.write(checked)
                        writer.launch(if (checked.size==1) checked.first().name.replace(Regex("[^一-龥a-zA-Z0-9 _-]"),"_")+".gnxt" else "GoodNotesX.gnxtpack")
                    }
                } }
            }
        }
    }
}
