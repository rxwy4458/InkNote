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
                is CloudFailure -> e.detail
                is java.io.IOException -> "同步文件读写失败，请检查笔记目录和可用空间"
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
    var browserCode by remember { mutableStateOf("") }
    var browser by remember { mutableStateOf(false) }
    var code by remember { mutableStateOf("") }
    var qr by remember { mutableStateOf<android.graphics.Bitmap?>(null) }
    var login by remember { mutableStateOf<Job?>(null) }
    var history by remember { mutableStateOf<List<Pair<Revision,String>>>(emptyList()) }
    var selected by remember { mutableStateOf<Revision?>(null) }
    val busy=CloudSession.busy
    fun run(block: suspend ()->Unit) = scope.launch { CloudSession.runTask(block) }
    fun dismiss() {
        login?.cancel()
        open=false; browser=false; browserCode=""; secret=""; key=""; code=""; qr=null; history=emptyList(); selected=null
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
    fun credentials(): JSONObject {
        if (!listOf(app,folder).all { it.matches(Regex("""[\p{L}\p{N} _-]{1,50}""")) && it.isNotBlank() })
            throw CloudFailure("应用名和子目录请使用文字、数字或下划线")
        if (key.isBlank() || key.all { it.isDigit() } || key.any { it.isWhitespace() }) throw CloudFailure("请复制百度后台的 AppKey，不要填写数字 AppID")
        if (secret.isBlank()) throw CloudFailure("请填写个人应用的 SecretKey")
        return JSONObject().put("app",app.trim()).put("folder",folder.trim()).put("key",key).put("secret",secret).put("wifi",true)
    }
    fun openPage(url: String) {
        try { ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW,Uri.parse(url))) }
        catch(e: Exception) { CloudSession.status="请先设置可用的系统浏览器" }
    }
    suspend fun finish(drive:BaiduDrive) {
        CloudSession.status="已获授权，正在读取百度账号…"
        withContext(Dispatchers.IO) { drive.identify() }
        cfg=drive.cfg; secret=""; key=""; browserCode=""; browser=false
        CloudSession.status="已授权，请确认目录后立即同步"
    }
    if (!open) return
    AlertDialog(onDismissRequest={ dismiss() },title={ Column {
            Text("云同步 · 百度网盘")
            Text(CloudSession.status,style=MaterialTheme.typography.bodySmall,modifier=Modifier.padding(top=6.dp))
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
        } },
        confirmButton={ TextButton(onClick={ dismiss() }) { Text("完成") } },
        text={
            Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                if (!cfg.has("account")) {
                    Text("个人应用直连 · 凭证仅保存在本机。应用名称须与百度后台完全一致。")
                    OutlinedTextField(app,{app=it},label={Text("应用名称")},singleLine=true,enabled=!busy)
                    OutlinedTextField(folder,{folder=it},label={Text("同步子目录")},singleLine=true,enabled=!busy)
                    OutlinedTextField(key,{key=it.trim()},label={Text("AppKey")},singleLine=true,enabled=!busy)
                    OutlinedTextField(secret,{secret=it.trim()},label={Text("SecretKey")},singleLine=true,visualTransformation=PasswordVisualTransformation(),
                        enabled=!busy,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password))
                    if (code.isNotBlank()) {
                        qr?.let { Image(it.asImageBitmap(),"百度授权二维码",Modifier.size(178.dp)) }
                        androidx.compose.foundation.text.selection.SelectionContainer { Text("设备授权码 $code") }
                        TextButton(onClick={ openPage("https://openapi.baidu.com/device") }) { Text("本机打开百度授权页") }
                    }
                    val ready=!busy && key.isNotBlank() && secret.isNotBlank()
                    if (login?.isActive==true && busy) {
                        TextButton(onClick={login?.cancel()}) { Text("取消本次登录") }
                    }
                    if (!browser) {
                        Button(enabled=ready,onClick={
                            login=run {
                                val drive=BaiduDrive(credentials(),vault)
                                CloudSession.status="正在申请设备码…"
                                val r=try { withContext(Dispatchers.IO) { drive.login.device() } }
                                catch(e: CloudFailure) {
                                    if (!e.retryable) throw e
                                    CloudSession.status="连接中断，正在重试一次…"
                                    delay(1200)
                                    withContext(Dispatchers.IO) { drive.login.device() }
                                }
                                code=r.getString("user_code")
                                val end=System.currentTimeMillis()+r.optLong("expires_in",300)*1000
                                CloudSession.status="请扫码或用本机打开授权页"
                                try {
                                    qr=withContext(Dispatchers.IO) { runCatching {
                                        val bytes=drive.qr(r.getString("qrcode_url"))
                                        android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.size)
                                    }.getOrNull() }
                                    if (qr==null) CloudSession.status="二维码加载失败，仍可用下方设备码授权"
                                    var retries=0
                                    while (true) {
                                        delay(maxOf(5L,r.optLong("interval",5))*1000)
                                        check(System.currentTimeMillis()<end) { "二维码过期，请重试" }
                                        try {
                                            if (withContext(Dispatchers.IO) { drive.login.token(r.getString("device_code")) }) break
                                            retries=0
                                            CloudSession.status="等待百度确认…"
                                        } catch (e: CloudFailure) {
                                            if (!e.retryable || ++retries>2) throw e
                                            CloudSession.status="正在重新连接，设备码仍有效…"
                                        }
                                    }
                                    finish(drive)
                                } finally { code=""; qr=null }
                            }
                        }) { Text("扫码登录") }
                        OutlinedButton(enabled=ready,onClick={
                            run {
                                val link=BaiduLogin(credentials()).browserUrl()
                                browser=true
                                CloudSession.status="在百度页面同意授权，将授权码复制回墨页"
                                openPage(link)
                            }
                        }) { Text("浏览器授权（免扫码）") }
                        Text("扫码失败时可使用浏览器授权。若百度提示回调地址不匹配，请在个人应用的安全设置中添加 oob。",style=MaterialTheme.typography.bodySmall)
                    } else {
                        OutlinedTextField(browserCode,{browserCode=it.trim()},label={Text("粘贴百度返回的授权码")},singleLine=true,visualTransformation=PasswordVisualTransformation())
                        Button(enabled=ready && browserCode.isNotBlank(),onClick={
                            login=run {
                                val drive=BaiduDrive(credentials(),vault)
                                val pasted=browserCode
                                CloudSession.status="正在兑换授权码…"
                                check(withContext(Dispatchers.IO){ drive.login.token(pasted,browser=true) })
                                finish(drive)
                            }
                        }) { Text("完成授权") }
                        TextButton(enabled=ready,onClick={run { openPage(BaiduLogin(credentials()).browserUrl()) }}) { Text("重新打开浏览器") }
                        TextButton(enabled=!busy,onClick={browser=false;browserCode="";CloudSession.status="请扫码登录"}) { Text("返回扫码登录") }
                    }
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
