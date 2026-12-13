package com.xnotes.ui

import android.content.ClipData
import android.graphics.Color
import android.text.Html
import com.xnotes.core.model.Rgba
import com.xnotes.core.text.CharStyle
import com.xnotes.core.text.FlowRange
import com.xnotes.core.text.TextFlow
import org.jsoup.Jsoup
import org.jsoup.nodes.Element
import org.jsoup.nodes.Node
import org.jsoup.nodes.TextNode

/** Convert only text and supported character properties. No embedded resources or scripts. */
internal object RichClip {
    private fun color(value:String?):Rgba? {
        val raw=value?.trim() ?: return null
        if(raw.startsWith("rgb(")){
            val v=raw.filter { it.isDigit() || it==',' }.split(',').mapNotNull { it.toIntOrNull() }
            if(v.size==3 && v.all { it in 0..255 })return Rgba(v[0],v[1],v[2])
        }
        return runCatching { val n=Color.parseColor(raw);Rgba(Color.red(n),Color.green(n),Color.blue(n)) }.getOrNull()
    }
    fun decode(html:String,base:CharStyle):List<Pair<String,CharStyle>> {
        require(html.length<=1500000)
        val result=mutableListOf<Pair<String,CharStyle>>()
        var pending=false
        fun emit(s:String,c:CharStyle){
            if(s.isEmpty())return
            if(pending&&result.isNotEmpty()&&!result.last().first.endsWith('\n'))result.add("\n" to c)
            pending=false
            result.add(s to c)
            require(result.size<5000)
        }
        fun walk(node:Node,parent:CharStyle,level:Int){
            if(level>64)error("nesting")
            if(node is TextNode){
                val s=node.wholeText
                if(s.isNotBlank()||(!pending&&s==" "))emit(s,parent)
                return
            }
            if(node !is Element)return
            val tag=node.normalName()
            if(tag in setOf("script","style","object","iframe","svg","head"))return
            if(tag=="br"){emit("\n",parent);return}
            val css=node.attr("style").lowercase().split(';').associate { it.substringBefore(':').trim() to it.substringAfter(':',"").trim() }
            val size=css["font-size"]?.let { raw ->
                raw.removeSuffix("px").removeSuffix("pt").toDoubleOrNull()?.takeIf { it.isFinite() }?.let { (it*if(raw.endsWith("px"))0.75 else 1.0).coerceIn(6.0,96.0) }
            }
            val deco=css["text-decoration"].orEmpty()+css["text-decoration-line"].orEmpty()
            val c=parent.copy(bold=parent.bold||tag in setOf("strong","b","h1","h2","h3")||css["font-weight"]=="bold"||(css["font-weight"]?.toIntOrNull()?:0)>=600,
                italic=parent.italic||tag=="em"||tag=="i"||css["font-style"]=="italic",
                underline=parent.underline||tag=="u"||"underline" in deco,
                strike=parent.strike||tag in setOf("s","del","strike")||"line-through" in deco,
                sizePt=size?:when(tag){"h1"->24.0;"h2"->20.0;"h3"->16.0;else->parent.sizePt},
                color=color(css["color"]?:node.attr("color"))?:parent.color,
                highlight=color(css["background-color"])?:if(tag=="mark")CharStyle.DEFAULT_HIGHLIGHT else parent.highlight)
            if(node.isBlock)pending=true
            if(tag=="li")emit("• ",c)
            node.childNodes().forEach { walk(it,c,level+1) }
            if(node.isBlock)pending=true
        }
        walk(Jsoup.parseBodyFragment(html).body(),base,0)
        return result
    }
    private fun hex(c:Rgba)="#%02x%02x%02x".format(c.r,c.g,c.b)
    fun copy(flow:TextFlow,r:FlowRange,plain:String):ClipData {
        val html=buildString {
            for(i in r.start.para..r.end.para){
                val p=flow.paragraphs.getOrNull(i)?:continue
                if(i!=r.start.para)append("<br>")
                var at=0
                for(run in p.runs){
                    val first=if(i==r.start.para)maxOf(0,r.start.offset-at) else 0
                    val end=if(i==r.end.para)minOf(run.text.length,r.end.offset-at) else run.text.length
                    at+=run.text.length
                    if(end<=first)continue
                    val c=run.style
                    append("<span style=\"")
                    if(c.bold)append("font-weight:bold;")
                    if(c.italic)append("font-style:italic;")
                    if(c.underline||c.strike)append("text-decoration:"+ (if(c.underline)"underline " else "")+(if(c.strike)"line-through" else "")+";")
                    c.sizePt?.let { append("font-size:"+it+"pt;") }
                    c.color?.let { append("color:"+hex(it)+";") }
                    c.highlight?.let { append("background-color:"+hex(it)+";") }
                    append("\">").append(Html.escapeHtml(run.text.substring(first,end))).append("</span>")
                }
            }
        }
        return ClipData.newHtmlText("InkNote",plain,html)
    }
}
