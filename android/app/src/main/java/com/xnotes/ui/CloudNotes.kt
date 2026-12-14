package com.xnotes.ui

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract as DC
import com.xnotes.platform.AppStorageDocumentsProvider as Storage
import org.json.*
import java.io.File
import java.util.UUID
import java.util.zip.*
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import kotlinx.coroutines.*

internal data class Revision(val id: String, val parent: String, val rev: String) {
    val file get() = "r_"+id+"_"+parent+"_"+rev+".json"
    companion object {
        val pattern = Regex("""r_([a-f0-9]{32})_([a-f0-9]{32})_([a-f0-9]{32})\.json""")
        fun parse(file: String) = pattern.matchEntire(file)?.destructured?.let { (a,b,c) -> Revision(a,b,c) }
    }
}

internal class CloudNotes(private val ctx: Context, private val editor: Editor, private val drive: CloudStore) {
    private val tree = requireNotNull(editor.browseRoot) { "请先选择笔记库" }
    private val root = editor.browseRootDocId(tree)
    private val resolver = ctx.contentResolver
    private val dir = File(ctx.cacheDir,"cloud-stage").apply { mkdirs() }
    private val cfg = drive.cfg
    private val state = ctx.getSharedPreferences("ink-index-"+(cfg.getString("account")+drive.root+tree).toByteArray().digest(),0)
    private val index = JSONObject(state.getString("index","{}")!!)
    private val local = File(dir,"current.zip")
    private val part = File(dir,"entry")
    private val incoming = File(dir,"download.zip")
    private val maxSize = 1024L*1024*1024
    private fun save() { check(state.edit().putString("index",index.toString()).commit()) }
    private fun copy(uri: String, to: File) {
        requireNotNull(resolver.openInputStream(Uri.parse(uri))).use { src -> to.outputStream().use { src.copyTo(it) } }
    }
    private fun snapshot(entry: BrowseEntry, old: JSONObject?, hash: String) {
        val id = old?.getString("id") ?: UUID.randomUUID().toString().replace("-","")
        val parent = old?.getString("rev") ?: "0".repeat(32)
        val entries = JSONArray()
        ZipFile(local).use { zip ->
            check(zip.getEntry("manifest.json") != null && zip.size() in 1..8192)
            var size = 0L
            for (item in zip.entries().asSequence()) {
                if (item.isDirectory) continue
                size += item.size
                check(item.size >= 0 && size <= maxSize)
                zip.getInputStream(item).use { src -> part.outputStream().use { src.copyTo(it) } }
                val sha = part.sha()
                if (part.length()>0) drive.put("b_$sha.bin",part)
                entries.put(JSONObject().put("name",item.name).put("hash",sha).put("size",part.length()))
            }
        }
        val data = JSONObject().put("title",entry.name.substringBeforeLast('.')).put("ext","."+entry.name.substringAfterLast('.').lowercase())
            .put("at",System.currentTimeMillis()).put("entries",entries).toString().toByteArray()
        val rev = Revision(id,parent,data.digest().take(32))
        part.writeBytes(data)
        drive.put(rev.file,part)
        index.put(entry.documentUri,JSONObject().put("id",id).put("rev",rev.rev).put("hash",hash))
        save()
    }
    private fun meta(rev: Revision): JSONObject {
        val bytes = drive.get(rev.file,4194304)
        check(bytes.digest().take(32)==rev.rev) { "版本校验失败" }
        return JSONObject(String(bytes,Charsets.UTF_8))
    }
    private fun download(info: JSONObject) {
        val entries = info.getJSONArray("entries")
        check(entries.length() in 1..8192)
        var size = 0L
        var valid = false
        ZipOutputStream(incoming.outputStream().buffered()).use { zip ->
            for (i in 0 until entries.length()) {
                val item = entries.getJSONObject(i)
                val name = item.getString("name")
                val hash = item.getString("hash")
                val n = item.getLong("size")
                check(hash.matches(Regex("[0-9a-f]{64}")) && n in 0..maxSize && name.isNotEmpty() &&
                    !name.startsWith("/") && ".." !in name.split('/') && '\\' !in name)
                size += n
                check(size <= maxSize)
                val file = if (name == "assets/source.pdf") File(dir,"$hash.pdf") else part
                if (n==0L) file.writeBytes(byteArrayOf())
                else if (file==part || !file.exists() || file.sha()!=hash) drive.get("b_$hash.bin",n,file)
                check(file.length()==n && file.sha()==hash) { "文件校验失败" }
                if (name=="manifest.json") {
                    check(n<=64*1024*1024)
                    val m = JSONObject(file.readText())
                    valid = m.getInt("version")==1 && "."+m.getString("format")==info.getString("ext")
                }
                zip.putNextEntry(ZipEntry(name))
                file.inputStream().use { it.copyTo(zip) }
                zip.closeEntry()
            }
        }
        check(valid)
    }
    private suspend fun install(rev: Revision, target: String?, label: String): String {
        val info = meta(rev)
        val ext = info.getString("ext")
        require(ext in listOf(".xnote",".xcanvas"))
        download(info)
        val scratch = File(dir,"check").apply { mkdirs() }
        try {
            incoming.inputStream().use {
                if (ext==".xcanvas") com.xnotes.format.CanvasCodec(com.xnotes.platform.AndroidImageCodec(),com.xnotes.platform.AndroidTextMeasurer()).read(it, scratch)
                else require(com.xnotes.format.DocumentCodec(com.xnotes.platform.AndroidImageCodec(),com.xnotes.platform.AndroidTextMeasurer()).read(it,scratch,scratch).pages.isNotEmpty())
            }
        } finally { scratch.deleteRecursively() }
        check(editor.browseRoot==tree)
        val title = info.getString("title").replace(Regex("""[\\/:*?"<>|\p{Cntrl}]"""),"_").trim().take(90).ifBlank { "笔记" }
        var uri: String? = null
        if (target!=null && tree==Storage.treeUri(ctx).toString()) {
            val base = Storage.rootDir(ctx).canonicalFile
            val dst = File(base,DC.getDocumentId(Uri.parse(target)).substringAfter('/')).canonicalFile
            check(dst.path.startsWith(base.path+File.separator) && dst.extension == ext.drop(1))
            val tmp = File.createTempFile(".inknote-", ".tmp",base)
            try {
                incoming.copyTo(tmp,overwrite=true)
                if (dst.isFile && dst.sha()==index.getJSONObject(target).getString("hash")) {
                    withContext(Dispatchers.Main) {
                        if (editor.tabs.tabFor(target)==null && editor.shownUri!=target && editor.secondary?.shownUri!=target && editor.browseRoot==tree) {
                            Files.move(tmp.toPath(),dst.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING)
                            uri = target
                        }
                    }
                }
            } finally { tmp.delete() }
        }
        if (uri==null) {
            val suffix = if (target!=null) " · 云端副本" else label
            val parent = DC.buildDocumentUriUsingTree(Uri.parse(tree),root)
            val dest = requireNotNull(DC.createDocument(resolver,parent,"application/octet-stream",title+suffix+ext))
            try {
                requireNotNull(resolver.openOutputStream(dest,"w")).use { out -> incoming.inputStream().use { it.copyTo(out) } }
            } catch(e: Exception) { runCatching { DC.deleteDocument(resolver,dest) }; throw e }
            uri = dest.toString()
            if (target!=null) index.getJSONObject(target).put("archived",true)
        }
        if (label!=" · 历史副本") {
            index.put(requireNotNull(uri),JSONObject().put("id",rev.id).put("rev",rev.rev).put("hash",incoming.sha()))
            save()
        }
        withContext(Dispatchers.Main) { editor.cloudChanged() }
        return title
    }
    fun history(): List<Pair<Revision,String>> = drive.index().mapNotNull { Revision.parse(it) }
        .sortedByDescending { drive.times[it.file] }.map { it to java.text.SimpleDateFormat("MM-dd HH:mm",java.util.Locale.CHINA)
            .format(java.util.Date((drive.times[it.file] ?: 0L)*1000))+" · "+it.rev.take(6) }
    fun describe(rev: Revision) = meta(rev).getString("title")
    suspend fun restore(rev: Revision): String {
        drive.index()
        return install(rev,null," · 历史副本")
    }
    suspend fun sync(): String {
        val revisions = drive.index().mapNotNull { Revision.parse(it) }
        val parents = revisions.associate { it.rev to it.parent }
        val ancestors = parents.values.toMutableSet()
        val docs = editor.filesUnder(tree,root,true).files.filter { it.name.substringAfterLast('.').lowercase() in listOf("xnote","xcanvas") }
        val live = docs.map { it.documentUri }.toSet()
        var up=0; var down=0; var skipped=0
        for (entry in docs) {
            currentCoroutineContext().ensureActive()
            val old = index.optJSONObject(entry.documentUri)
            try {
                copy(entry.documentUri,local)
                val hash = local.sha()
                if (hash==old?.optString("hash")) continue
                snapshot(entry,old?.takeUnless { it.optBoolean("archived") },hash)
                if (old!=null && !old.optBoolean("archived")) ancestors.add(old.getString("rev"))
                up++
            } catch (e: ZipException) { skipped++ }
        }
        for (head in revisions.filter { it.rev !in ancestors }) {
            val chain = hashSetOf<String>()
            var cur: String? = head.rev
            while (cur!=null && chain.add(cur)) cur=parents[cur]
            val keys = index.keys().asSequence().filter { index.getJSONObject(it).optString("id")==head.id }.toList()
            if (keys.any { index.getJSONObject(it).optString("rev")==head.rev }) continue
            val dest = keys.firstOrNull { it in live && !index.getJSONObject(it).optBoolean("archived") && index.getJSONObject(it).getString("rev") in chain }
            install(head,dest,if (keys.isEmpty()) "" else " · 冲突副本")
            down++
        }
        dir.listFiles()?.filter { it.extension!="pdf" || it.lastModified()<System.currentTimeMillis()-86400000L }?.forEach { it.delete() }
        return "上传 $up · 下载 $down"+if(skipped>0) " · 暂跳过 $skipped 个写入中的文件" else ""
    }
}
