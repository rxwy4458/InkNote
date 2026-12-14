package com.xnotes.ui

import android.content.Context
import android.net.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.*
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject

private object CloudSession {
    var busy by mutableStateOf(false)
    var status by mutableStateOf("未连接 · 仅保存在本机")
    suspend fun runTask(task: suspend () -> Unit) {
        if (busy) return
        busy = true
        try { task() }
        catch(e: CancellationException) { status="已暂停"; throw e }
        catch(e: Exception) {
            status = when (e) {
                is java.io.IOException -> "连接或读写失败，稍后重试"
                is IllegalStateException, is IllegalArgumentException -> e.message?.takeIf { !it.contains("http") }?.take(72) ?: "请检查设置"
                else -> "未完成，请核对凭证、网盘目录及权限"
            }
        } finally { busy=false }
    }
    suspend fun sync(ctx: Context, editor: Editor, automatic: Boolean, action: (suspend (CloudNotes)->String)? = null) {
        val vault=CloudVault(ctx)
        val cfg=withContext(Dispatchers.IO) { vault.read() }
        if (!cfg.has("access_token") || automatic && !cfg.optBoolean("auto")) return
        if (editor.browseRoot==null) { status="请先选择笔记库"; return }
        if (cfg.optBoolean("wifi")) {
            val mgr=ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            if (mgr.getNetworkCapabilities(mgr.activeNetwork)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)!=true) {
                status="等待 Wi-Fi"; return
            }
        }
        status="正在检查云端版本…"
        val result=withContext(Dispatchers.IO) {
            val notes=CloudNotes(ctx,editor,BaiduDrive(cfg,vault))
            if (action==null) notes.sync() else action(notes)
        }
        status=java.text.SimpleDateFormat("HH:mm",java.util.Locale.CHINA).format(java.util.Date())+" · "+result
    }
}

@Composable
internal fun CloudAuto(editor: Editor) {
    val ctx=LocalContext.current.applicationContext
    LaunchedEffect(editor) {
        delay(5000)
        while (isActive) {
            if (java.io.File(ctx.noBackupFilesDir,"baidu.enc").exists())
                CloudSession.runTask { CloudSession.sync(ctx,editor,true) }
            delay(60000)
        }
    }
}

@Composable
internal fun CloudPanel(editor: Editor) {
    val ctx=LocalContext.current
    val scope=rememberCoroutineScope()
    var open by remember { mutableStateOf(false) }
    val vault=remember { CloudVault(ctx) }
    var cfg by remember { mutableStateOf(JSONObject()) }
    var key by remember { mutableStateOf("") }
    var secret by remember { mutableStateOf("") }
    var app by remember { mutableStateOf("墨页InkNote") }
    var folder by remember { mutableStateOf("InkNote") }
    var code by remember { mutableStateOf("") }
    var qr by remember { mutableStateOf<android.graphics.Bitmap?>(null) }
    var login by remember { mutableStateOf<Job?>(null) }
    var history by remember { mutableStateOf<List<Pair<Revision,String>>>(emptyList()) }
    var selected by remember { mutableStateOf<Revision?>(null) }
    val busy=CloudSession.busy
    fun run(block: suspend ()->Unit) = scope.launch { CloudSession.runTask(block) }
    fun dismiss() {
        login?.cancel()
        open=false; secret=""; key=""; code=""; qr=null; history=emptyList(); selected=null
    }
    fun setting(field:String,value:Boolean) {
        run {
            val next=withContext(Dispatchers.IO) { vault.read().put(field,value).also { vault.save(it) } }
            cfg=next
        }
    }
    TemplateAction("云同步 · 百度网盘") {
        runCatching { vault.read() }.onSuccess {
            cfg=it; app=it.optString("app","墨页InkNote"); folder=it.optString("folder","InkNote")
            if (it.has("account") && CloudSession.status.startsWith("未连接")) CloudSession.status="已连接"
        }.onFailure { CloudSession.status="凭证读取失败，请重新授权" }
        open=true
    }
    if (!open) return
    AlertDialog(onDismissRequest={ dismiss() },title={ Text("云同步 · 百度网盘") },
        confirmButton={ TextButton(onClick={ dismiss() }) { Text("完成") } },
        text={
            Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                Text(CloudSession.status)
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (!cfg.has("account")) {
                    Text("个人应用直连 · 凭证仅保存在本机。应用名称须与百度后台完全一致。")
                    OutlinedTextField(app,{app=it},label={Text("应用名称")},singleLine=true)
                    OutlinedTextField(folder,{folder=it},label={Text("同步子目录")},singleLine=true)
                    OutlinedTextField(key,{key=it.trim()},label={Text("AppKey")},singleLine=true)
                    OutlinedTextField(secret,{secret=it.trim()},label={Text("SecretKey")},singleLine=true,visualTransformation=PasswordVisualTransformation(),
                        keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password))
                    if (code.isNotBlank()) {
                        qr?.let { Image(it.asImageBitmap(),"百度授权二维码",Modifier.size(178.dp)) }
                        androidx.compose.foundation.text.selection.SelectionContainer { Text("授权码 $code") }
                        TextButton(onClick={
                            ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW,Uri.parse("https://openapi.baidu.com/device")))
                        }) { Text("本机打开百度授权页") }
                    }
                    Button(enabled=!busy && key.isNotBlank() && secret.isNotBlank(),onClick={
                        login=run {
                            check(listOf(app,folder).all { it.matches(Regex("""[\p{L}\p{N} _-]{1,50}""")) && it.isNotBlank() }) { "应用名和子目录请使用文字、数字或下划线" }
                            val data=JSONObject().put("app",app.trim()).put("folder",folder.trim()).put("key",key).put("secret",secret).put("wifi",true)
                            val drive=BaiduDrive(data,vault)
                            CloudSession.status="正在获取二维码…"
                            val r=withContext(Dispatchers.IO) { drive.device() }
                            code=r.getString("user_code")
                            CloudSession.status="请扫码或打开授权页输入授权码"
                            try {
                                qr=withContext(Dispatchers.IO) { runCatching {
                                    val bytes=drive.qr(r.getString("qrcode_url"))
                                    android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.size)
                                }.getOrNull() }
                                val end=System.currentTimeMillis()+r.optLong("expires_in",300)*1000
                                while (true) {
                                    delay(maxOf(5L,r.optLong("interval",5))*1000)
                                    check(System.currentTimeMillis()<end) { "二维码过期，请重试" }
                                    if (withContext(Dispatchers.IO) { drive.token(r.getString("device_code")) }) break
                                }
                                withContext(Dispatchers.IO) { drive.identify() }
                                cfg=data; secret=""; key=""
                                CloudSession.status="已授权，请确认目录后立即同步"
                            } finally { code=""; qr=null }
                        }
                    }) { Text("扫码登录") }
                } else {
                    Text(cfg.optString("name")+" · "+cfg.optString("account"))
                    Text("/apps/"+cfg.optString("app")+"/"+cfg.optString("folder"))
                    Text("同步此笔记库的全部 .xnote 和 .xcanvas。首次同步自动建目录。两边都有修改时保留副本。")
                    for ((field,label) in listOf("auto" to "自动同步（应用运行时）","wifi" to "仅 Wi-Fi 同步")) {
                        Row(verticalAlignment=androidx.compose.ui.Alignment.CenterVertically) {
                            Text(label,Modifier.weight(1f))
                            Switch(checked=cfg.optBoolean(field),onCheckedChange={setting(field,it)},enabled=!busy)
                        }
                    }
                    Button(enabled=!busy,onClick={ run { CloudSession.sync(ctx,editor,false) } }) { Text("立即同步") }
                    TextButton(enabled=!busy,onClick={ run {
                        CloudSession.sync(ctx,editor,false) { notes ->
                            val list=notes.history()
                            withContext(Dispatchers.Main) { history=list; selected=null }
                            "共 "+list.size+" 个版本，点选查看名称"
                        }
                    } }) { Text("历史版本") }
                    selected?.let { rev ->
                        Button(enabled=!busy,onClick={run {
                            CloudSession.sync(ctx,editor,false) { "已恢复副本 · "+it.restore(rev) }
                        }}) { Text("恢复为新副本") }
                    }
                    if (history.isNotEmpty()) Column(Modifier.heightIn(max=180.dp).verticalScroll(rememberScrollState())) {
                        for ((rev,label) in history) TextButton(enabled=!busy,onClick={ run {
                            CloudSession.sync(ctx,editor,false) { notes ->
                                val title=notes.describe(rev)
                                withContext(Dispatchers.Main) { selected=rev }
                                "$title · $label"
                            }
                        } }) { Text(label) }
                    }
                    TextButton(enabled=!busy,onClick={
                        vault.clear(); cfg=JSONObject(); history=emptyList(); selected=null
                        CloudSession.status="已退出 · 本地笔记仍保留"
                    }) { Text("退出或换号") }
                }
            }
        })
}
