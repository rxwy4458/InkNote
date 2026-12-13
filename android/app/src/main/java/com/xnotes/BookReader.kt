package com.xnotes

import android.app.Activity
import android.os.Bundle
import android.content.Intent
import android.net.Uri
import android.widget.*
import android.view.*
import android.text.*
import java.io.*
import java.util.zip.ZipFile
import javax.xml.parsers.DocumentBuilderFactory
import org.w3c.dom.Element

class BookReader : Activity() {
    private val prefs by lazy { getSharedPreferences("reader",0) }
    private val body by lazy { TextView(this) }
    private val ink by lazy { BookInk(body) }
    private val counter by lazy { TextView(this) }
    private var size = 19
    private var key = ""
    private var source = ""
    private var offset = 0
    private var breaks = listOf(0)
    private var index = 0
    @Volatile private var generation = 0
    private fun choose() {
        startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),31)
    }
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        size=prefs.getInt("size",19)
        val blue=0xff154e90.toInt()
        val surface=0xffeef4fb.toInt()
        val root=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            setBackgroundColor(0xfffcfbf6.toInt())
            setOnApplyWindowInsetsListener { v,i ->
                v.setPadding(i.systemWindowInsetLeft,i.systemWindowInsetTop,i.systemWindowInsetRight,i.systemWindowInsetBottom); i
            }
        }
        fun row()=LinearLayout(this).apply {
            gravity=Gravity.CENTER
            setBackgroundColor(surface)
            root.addView(this,-1,-2)
        }
        fun LinearLayout.action(label:String, f:()->Unit){
            addView(Button(this@BookReader).apply {
                setPadding(0,0,0,0);text=label;setTextColor(blue);setBackgroundColor(surface)
                isAllCaps=false
                minWidth=0
                setOnClickListener { f() }
            },LinearLayout.LayoutParams(0,-2,1f))
        }
        row().apply {
            action("‹ 返回"){ finish() }
            action("打开"){ choose() }
            val label = TextView(this@BookReader).apply {
                gravity=Gravity.CENTER
                text=size.toString()
                setTextColor(blue)
            }
            fun adjust(delta:Int){
                size=(size+delta).coerceIn(11,39)
                label.text=size.toString()
                prefs.edit().putInt("size",size).apply()
                paginate()
            }
            action("A−"){ adjust(-2) }
            addView(label,LinearLayout.LayoutParams(0,-2,.55f))
            action("A＋"){ adjust(2) }
        }
        body.setTextIsSelectable(true);body.setTextColor(0xff1c324a.toInt());body.setLineSpacing(0f,1.35f)
        body.includeFontPadding=false;body.breakStrategy=Layout.BREAK_STRATEGY_SIMPLE
        body.text="打开 EPUB、TXT、MOBI 或 AZW 系列电子书"
        val m=(18*resources.displayMetrics.density).toInt()
        val frame = FrameLayout(this)
        frame.addView(body,-1,-1)
        frame.addView(ink,-1,-1)
        body.setOnScrollChangeListener { _,_,_,_,_ -> ink.invalidate() }
        root.addView(frame,LinearLayout.LayoutParams(-1,0,1f).apply { setMargins(m,m,m,m) })
        row().apply {
            action("上一页"){ show(index-1) }
            counter.gravity=Gravity.CENTER
            counter.setTextColor(blue)
            counter.textSize=12f
            addView(counter,LinearLayout.LayoutParams(0,-2,1.45f))
            action("下一页"){ show(index+1) }
            val draw = Button(this@BookReader).apply {
                text="指写";contentDescription="用手指书写，手写笔可直接落笔";setPadding(0,0,0,0);setTextColor(0xff145aab.toInt());setBackgroundColor(0xffeef4fb.toInt())
                setOnClickListener {
                    ink.finger = !ink.finger
                    text = if (ink.finger) "完成" else "指写"
                    setBackgroundColor(if (ink.finger) 0xffc3dfff.toInt() else 0xffeef4fb.toInt())
                }
            }
            addView(draw, LinearLayout.LayoutParams(0,-2,1f))
            action("撤销"){ ink.undo() }
        }
        setContentView(root)
        if(!prefs.getBoolean("inkHint",false)){
            Toast.makeText(this,"长按选字，手写笔可直接写。点「指写」用手指批注。",Toast.LENGTH_LONG).show()
            prefs.edit().putBoolean("inkHint",true).apply()
        }
        body.addOnLayoutChangeListener { _,l,t,r,b,ol,ot,oright,ob -> if(r-l!=oright-ol||b-t!=ob-ot)paginate() }
        val uri=prefs.getString("last",null)
        if(uri==null)choose() else load(Uri.parse(uri))
    }
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?) {
        super.onActivityResult(requestCode,resultCode,data)
        if(resultCode==RESULT_OK)data?.data?.let { uri ->
            runCatching { contentResolver.takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION) };load(uri)
        }
    }
    private var loading=0
    private fun load(uri:Uri){
        val token=++loading
        counter.text="读取中"
        Thread {
            val result=runCatching {
                val f=File.createTempFile("book",".tmp",cacheDir)
                try {
                    contentResolver.openInputStream(uri)!!.use { input -> f.outputStream().use { out ->
                        val buf=ByteArray(65536)
                        while(true){val n=input.read(buf);if(n<0)break;out.write(buf,0,n);require(f.length()<64000000)}
                    } }
                    BookText.read(f).trim().also { require(it.isNotEmpty()) }
                } finally { f.delete() }
            }
            runOnUiThread {
                if(token==loading&&!isDestroyed)result.fold({
                    breaks=listOf(0);index=0;source=it;key=uri.toString();offset=prefs.getInt(key,0);prefs.edit().putString("last",key).apply()
                    ink.open(key)
                    body.post { paginate() }
                },{
                    counter.text="打开失败"
                    Toast.makeText(this,"无法读取，请使用无加密 EPUB、TXT 或普通 PalmDOC 电子书",Toast.LENGTH_LONG).show()
                })
            }
        }.start()
    }
    private fun paginate(){
        if(source.isEmpty()||body.width<=0||body.height<=0)return
        val text=source;val token=++generation;val width=body.width;val height=body.height
        body.textSize=size.toFloat()
        val paint=TextPaint(body.paint)
        counter.text="分页中"
        Thread {
            val pages=mutableListOf(0)
            var start=0
            while(start<text.length){ if(token!=generation)return@Thread
                val end=minOf(start+8192,text.length)
                val layout=StaticLayout.Builder.obtain(text.substring(start,end),0,end-start,paint,width)
                    .setIncludePad(false).setLineSpacing(0f,1.35f).build()
                var line=0
                while(line<layout.lineCount){
                    val top=layout.getLineTop(line)
                    do { line++ } while(line<layout.lineCount&&layout.getLineBottom(line+1)<=top+height-3)
                    if(line==layout.lineCount)break
                    pages.add(start+layout.getLineStart(line))
                }
                if(end==text.length)break
                if(pages.last()<=start)pages.add(end)
                start=pages.last()
            }
            runOnUiThread { if(token==generation&&!isDestroyed){breaks=pages;show(pages.indexOfLast { it<=offset })} }
        }.start()
    }
    private fun show(i:Int){
        if(i !in breaks.indices||source.isEmpty())return
        index=i;offset=breaks[i];body.text=source.substring(offset,breaks.getOrNull(i+1)?:source.length)
        ink.page(offset)
        counter.text="${i+1} / ${breaks.size}";prefs.edit().putInt(key,offset).apply()
    }
}
internal object BookText {
    private fun plain(s:String)=Html.fromHtml(s.replace(Regex("(?is)<(head|style|script)\\b[^>]*>.*?</\\1>"),""),Html.FROM_HTML_MODE_COMPACT).toString()
    fun read(f:File):String {
        val header=f.inputStream().use { input -> ByteArray(80).also { input.read(it) } }
        if(String(header,0,2)=="PK")return ZipFile(f).use { z ->
            var left=24000000
            fun entry(path:String):String {
                val e=requireNotNull(z.getEntry(path));require(e.size in 0L..left.toLong());left-=e.size.toInt()
                return z.getInputStream(e).bufferedReader().use { it.readText() }
            }
            fun xml(path:String):org.w3c.dom.Document {
                val s=entry(path);require(!s.contains("<!DOCTYPE",true))
                return DocumentBuilderFactory.newInstance().apply { isNamespaceAware=true }.newDocumentBuilder().parse(s.byteInputStream())
            }
            val opf=(xml("META-INF/container.xml").getElementsByTagNameNS("*","rootfile").item(0) as Element).getAttribute("full-path")
            val manifest=xml(opf)
            fun tags(tag:String):List<Element>{
                val list=manifest.getElementsByTagNameNS("*",tag)
                return List(list.length){list.item(it) as Element}
            }
            val files=tags("item").associate { it.getAttribute("id") to it.getAttribute("href") }
            tags("itemref").mapNotNull { files[it.getAttribute("idref")] }.joinToString("\n\n"){
                val name=java.io.File("/"+opf).parentFile!!
                plain(entry(File(name,Uri.decode(it.substringBefore('#'))).canonicalPath.removePrefix("/")))
            }
        }
        require(f.length()<=24000000)
        val b=f.readBytes()
        if(String(header,60,8)!="BOOKMOBI"){
            require(!header.contains(0));return b.toString(Charsets.UTF_8).removePrefix("\uFEFF")
        }
        fun u(i:Int)=b[i].toInt() and 255
        fun h(i:Int)=u(i)*256+u(i+1)
        fun word(i:Int)=h(i)*65536+h(i+2)
        val count=h(76)
        fun pos(i:Int)=if(i==count)b.size else word(78+i*8)
        val rec=pos(0);val compression=h(rec)
        require(h(rec+12)==0&&compression in 1..2&&h(rec+8)<count)
        val flags=if(word(rec+20)>=228)h(rec+242) else 0
        val out=ByteArray(word(rec+4).also { require(it in 1..24000000) })
        var n=0
        for(i in 1..h(rec+8)){
            var at=pos(i);var end=pos(i+1)
            repeat(Integer.bitCount(flags shr 1)){
                var length=0
                for(j in 0..3){val v=u(end-j-1);length=length or ((v and 127) shl (7*j));if(v>=128)break}
                end-=length
            }
            if(flags and 1!=0)end-=(u(end-1) and 3)+1
            while(at<end&&n<out.size){
                val v=u(at++)
                when{
                    compression==1||v==0||v in 9..127 -> out[n++]=v.toByte()
                    v<9 -> repeat(v){out[n++]=b[at++]}
                    v>=192 -> {out[n++]=32;out[n++]=(v xor 128).toByte()}
                    else -> {val pair=(v and 63)*256+u(at++);repeat((pair and 7)+3){out[n]=out[n-(pair shr 3)];n++}}
                }
            }
        }
        require(n==out.size)
        return plain(out.toString(if(word(rec+28)==1252)charset("windows-1252") else Charsets.UTF_8))
    }
}
