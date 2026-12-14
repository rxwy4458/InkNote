package com.xnotes.ui

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.*
import java.net.*
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.*
import javax.crypto.spec.GCMParameterSpec

internal fun ByteArray.digest(algorithm: String = "SHA-256") =
    MessageDigest.getInstance(algorithm).digest(this).joinToString("") { "%02x".format(it) }
internal fun File.sha(): String {
    val hash = MessageDigest.getInstance("SHA-256")
    inputStream().buffered().use { input ->
        val buf = ByteArray(65536)
        while (true) {
            val n = input.read(buf)
            if (n < 0) break
            hash.update(buf,0,n)
        }
    }
    return hash.digest().joinToString("") { "%02x".format(it) }
}

internal class CloudVault(ctx: Context) {
    private val file = AtomicFile(File(ctx.noBackupFilesDir, "baidu.enc"))
    private fun key(): SecretKey {
        val name = "inknote.baidu"
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        return store.getKey(name,null) as? SecretKey ?: KeyGenerator.getInstance("AES","AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(name, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build())
        }.generateKey()
    }
    fun read(): JSONObject {
        if (!file.baseFile.exists()) return JSONObject()
        val data = file.readFully()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,data.copyOf(12)))
        return JSONObject(String(cipher.doFinal(data,12,data.size-12),Charsets.UTF_8))
    }
    fun save(value: JSONObject) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE,key())
        val data = cipher.iv + cipher.doFinal(value.toString().toByteArray())
        val out = file.startWrite()
        try { out.write(data); file.finishWrite(out) }
        catch(e: Exception) { file.failWrite(out); throw e }
    }
    fun clear() = file.delete()
}

internal interface CloudStore {
    val cfg: JSONObject
    val root: String
    val times: Map<String,Long>
    fun index(): Set<String>
    fun get(name: String, limit: Long, file: File? = null): ByteArray
    fun put(name: String, file: File)
}

internal class BaiduDrive(override val cfg: JSONObject, val vault: CloudVault) : CloudStore {
    private val oauth = "https://openapi.baidu.com/oauth/2.0/"
    private val api = "https://pan.baidu.com/rest/2.0/xpan/"
    private val access get() = cfg.getString("access_token")
    override val root get() = "/apps/"+cfg.getString("app")+"/"+cfg.getString("folder")
    private fun esc(value: String) = URLEncoder.encode(value,"UTF-8").replace("+","%20")
    private fun encode(fields: Map<String,String>) = fields.entries.joinToString("&") { it.key+"="+esc(it.value) }
    private fun transfer(address: String, body: ByteArray? = null, mime: String = "application/x-www-form-urlencoded",
                         limit: Long = 8388608, file: File? = null, redirects: Int = 0): ByteArray {
        val url = URL(address)
        require(redirects < 6 && url.protocol == "https" && listOf(".baidu.com",".baidupcs.com",".bcebos.com").any { url.host.endsWith(it) })
        val conn = url.openConnection() as HttpURLConnection
        try {
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 15000
            conn.readTimeout = 45000
            conn.setRequestProperty("User-Agent","pan.baidu.com")
            if (body != null) {
                conn.doOutput = true
                conn.setRequestProperty("Content-Type",mime)
                conn.setFixedLengthStreamingMode(body.size)
                conn.outputStream.use { it.write(body) }
            }
            if (conn.responseCode in 301..308 && body == null) {
                return transfer(URL(url,conn.getHeaderField("Location")).toString(),limit=limit,file=file,redirects=redirects+1)
            }
            val bytes = ByteArrayOutputStream()
            val output: OutputStream = file?.outputStream() ?: bytes
            output.use { out ->
                (if (conn.responseCode in 200..299) conn.inputStream else conn.errorStream ?: error("网盘连接失败")).use { input ->
                    val buf = ByteArray(65536)
                    var total = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        total += n
                        check(total <= limit) { "下载超出预期大小" }
                        out.write(buf,0,n)
                    }
                }
            }
            return bytes.toByteArray()
        } finally { conn.disconnect() }
    }
    fun qr(url: String) = transfer(url.replaceFirst("http://","https://"),limit=1048576)
    private fun json(data: ByteArray) = JSONObject(String(data,Charsets.UTF_8))
    fun device() = json(transfer(oauth+"device/code?response_type=device_code&scope=basic,netdisk&client_id="+esc(cfg.getString("key"))))
    fun token(code: String? = null): Boolean {
        val fields = mapOf("client_id" to cfg.getString("key"),"client_secret" to cfg.getString("secret")) +
            (if (code == null) mapOf("grant_type" to "refresh_token","refresh_token" to cfg.getString("refresh_token"))
            else mapOf("grant_type" to "device_token","code" to code))
        val r = json(transfer(oauth+"token?"+encode(fields)))
        if (r.optString("error") in listOf("authorization_pending","slow_down")) return false
        check(r.has("access_token")) { "授权失败，请核对应用凭证或重新登录" }
        cfg.put("access_token",r.getString("access_token")).put("expires",System.currentTimeMillis()+r.getLong("expires_in")*1000)
        if (r.has("refresh_token")) cfg.put("refresh_token",r.getString("refresh_token"))
        if (code == null) vault.save(cfg)
        return true
    }
    private fun checked(obj: JSONObject, allow: Int = 0): JSONObject {
        val e = obj.optInt("errno",obj.optInt("error_code",0))
        check(e == 0 || e == allow) { "百度网盘错误 $e，请核对目录、权限和授权状态" }
        return obj
    }
    private fun request(method: String, query: Map<String,String> = emptyMap(), body: Map<String,String>? = null,
                        kind: String = "file", allow: Int = 0): JSONObject {
        val url = api+kind+"?method="+method+"&"+encode(query+("access_token" to access))
        return checked(json(transfer(url,body?.let { encode(it).toByteArray() })),allow)
    }
    fun identify() {
        val user = request("uinfo",kind="nas")
        cfg.put("account",user.getString("uk")).put("name",user.optString("netdisk_name").ifBlank { user.optString("baidu_name") })
        vault.save(cfg)
    }
    private val files = HashMap<String,String>()
    override val times = HashMap<String,Long>()
    override fun index(): Set<String> {
        if (cfg.optLong("expires") < System.currentTimeMillis()+600000) check(token())
        fun list(): JSONObject = request("list",mapOf("dir" to root,"order" to "name","start" to files.size.toString(),"limit" to "1000"),allow=-9)
        var page = list()
        if (page.optInt("errno") == -9) {
            for (dir in listOf(root.substringBeforeLast('/'),root)) {
                request("create",body=mapOf("path" to dir,"isdir" to "1","size" to "0","rtype" to "0","block_list" to "[]"),allow=-8)
            }
            page = list()
        }
        while (true) {
            val rows = page.getJSONArray("list")
            val old = files.size
            for (i in 0 until rows.length()) {
                val row = rows.getJSONObject(i)
                times[row.getString("server_filename")] = row.optLong("server_mtime")
                files[row.getString("server_filename")] = row.getString("fs_id")
            }
            if (rows.length()<1000) break
            check(files.size>old)
            page = list()
        }
        return files.keys.toSet()
    }
    override fun get(name: String, limit: Long, file: File?): ByteArray {
        val id = files.getValue(name)
        val row = request("filemetas",mapOf("fsids" to "[$id]","dlink" to "1"),kind="multimedia").getJSONArray("list").getJSONObject(0)
        val link = row.getString("dlink").replaceFirst("http://","https://")
        return transfer(link+(if ('?' in link) "&" else "?")+"access_token="+esc(access),limit=limit,file=file)
    }
    override fun put(name: String, file: File) {
        if (files.containsKey(name)) return
        val path = "$root/$name"
        val block = 4*1024*1024
        RandomAccessFile(file,"r").use { input ->
            fun chunk(i: Int): ByteArray {
                val start = i.toLong()*block
                input.seek(start)
                return ByteArray(minOf(block.toLong(),input.length()-start).toInt()).also { input.readFully(it) }
            }
            val hashes = JSONArray()
            for (i in 0 until maxOf(1,((input.length()+block-1)/block).toInt())) hashes.put(chunk(i).digest("MD5"))
            val base = mapOf("path" to path,"size" to file.length().toString(),"isdir" to "0","rtype" to "0","block_list" to hashes.toString())
            val pre = request("precreate",body=base+("autoinit" to "1"))
            if (pre.optInt("return_type") != 2) {
                val upload = pre.getString("uploadid")
                val parts = pre.getJSONArray("block_list")
                for (k in 0 until parts.length()) {
                    val i = parts.getInt(k)
                    val params = encode(mapOf("access_token" to access,"type" to "tmpfile","path" to path,"uploadid" to upload,"partseq" to i.toString()))
                    val boundary = "InkNote"+java.util.UUID.randomUUID()
                    val data = "--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"part\"\r\nContent-Type: application/octet-stream\r\n\r\n".toByteArray() + chunk(i) + "\r\n--$boundary--\r\n".toByteArray()
                    val res = checked(json(transfer("https://d.pcs.baidu.com/rest/2.0/pcs/superfile2?method=upload&$params",data,"multipart/form-data; boundary=$boundary")))
                    check(res.getString("md5").equals(hashes.getString(i),true))
                }
                request("create",body=base+("uploadid" to upload))
            }
            files[name] = ""
        }
    }
}
