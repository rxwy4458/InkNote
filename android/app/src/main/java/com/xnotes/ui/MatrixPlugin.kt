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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.xnotes.ui.theme.LocalPalette
import com.xnotes.ui.theme.toComposeColor
import kotlinx.coroutines.*
import org.json.JSONObject
import java.util.zip.ZipInputStream

private fun matrixPrefs(context: Context) = context.getSharedPreferences("matrix-v1", Context.MODE_PRIVATE)
internal fun matrixDocument(context: Context, title: String): String {
    val preset = matrixPrefs(context).getString("preset", null)
    return JSONObject().put("kind","matrix").put("title",title)
        .put("preset", preset?.let { JSONObject(it) }).toString()
}

// Android reads the declarative part of the package. No downloaded JavaScript runs.
private fun readMatrixPackage(context: Context, uri: android.net.Uri): String {
    val files = mutableMapOf<String, String>()
    val input = requireNotNull(context.contentResolver.openInputStream(uri))
    ZipInputStream(input.buffered()).use { zip ->
        var left = 512 * 1024
        var count = 0
        val buf = ByteArray(4096)
        while (true) {
            val entry = zip.nextEntry ?: break
            require(++count <= 32)
            val data = java.io.ByteArrayOutputStream()
            while (true) {
                val n = zip.read(buf)
                if (n < 0) break
                left -= n
                require(left >= 0)
                data.write(buf, 0, n)
            }
            if (entry.name in listOf("plugin.json", "mobile.json")) {
                require(entry.name !in files && data.size() <= 16384)
                files[entry.name] = data.toString("UTF-8")
            }
        }
    }
    val manifest = JSONObject(files.getValue("plugin.json"))
    require(manifest.getString("id") == "matrix-canvas" && manifest.getInt("apiVersion") == 1)
    val preset = JSONObject(files.getValue("mobile.json"))
    require(preset.getString("engine") == "matrix" && preset.getInt("version") == 1)
    for (key in listOf("templates","layers")) {
        val names = preset.getJSONArray(key)
        require(names.length() in 1..12)
        for (i in 0 until names.length()) {
            val name = names.get(i)
            require(name is String && name.isNotBlank() && name.length <= 40)
        }
    }
    return preset.toString()
}

@Composable
internal fun MatrixSettingsRow() {
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val p = LocalPalette.current
    val scope = rememberCoroutineScope()
    val prefs = remember { matrixPrefs(ctx) }
    var installed by remember { mutableStateOf(prefs.contains("preset")) }
    var message by remember { mutableStateOf("") }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            try {
                val data = withContext(Dispatchers.IO) { readMatrixPackage(ctx, uri) }
                prefs.edit().putString("preset", data).apply()
                installed = true
                message = "已导入。新建二维模板画布即可使用。"
            } catch (_: Exception) { message = "请选择有效的 InkNote 二维画布插件包。" }
        }
    }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(p.surface.toComposeColor()).padding(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("二维画布插件", color = p.text.toComposeColor(), modifier = Modifier.weight(1f))
            Text(if (installed) "重新导入  ›" else "导入插件  ›", color = p.accent.toComposeColor(), fontSize = 15.sp,
                modifier = Modifier.clickable { picker.launch(arrayOf("*/*")) }.padding(vertical = 8.dp))
        }
        if (installed) Text("已安装  ·  恢复默认", color = p.accent.toComposeColor(),
            modifier = Modifier.clickable { prefs.edit().remove("preset").apply(); installed = false; message = "" }.padding(vertical = 8.dp))
        if (message.isNotEmpty()) Text(message, color = p.text.toComposeColor(), fontSize = 13.sp)
    }
}
