package com.xnotes.modules

import com.xnotes.core.infinite.CanvasBackground
import com.xnotes.core.infinite.InfiniteDocument
import com.xnotes.core.model.*
import org.json.JSONObject
import java.util.Locale

/** Portable templates contain settings only. Documents own their contents and identity. */
internal sealed interface Created {
    data class Note(val value: Document) : Created
    data class Plane(val value: InfiniteDocument) : Created
}

internal interface TemplateModule {
    val id: String
    val title: String
    val defaults: JSONObject
    fun validate(data: JSONObject)
    fun create(data: JSONObject, title: String, now: Long): Created
}

internal fun JSONObject.only(vararg fields: String) {
    require(keys().asSequence().toSet() == fields.toSet()) { "模板字段不属于当前模块或缺少必填项" }
}

internal fun JSONObject.word(key: String): String =
    get(key) as? String ?: error("字段 $key 必须是文本")

internal fun JSONObject.flag(key: String): Boolean =
    get(key) as? Boolean ?: error("字段 $key 必须是开关")

internal data class Preset(val name: String, val module: TemplateModule, val data: JSONObject) {
    fun encode(): String {
        require(name.isNotBlank() && name.length <= 64 && name.none { it.isISOControl() }) { "模板名长度须为 1 到 64" }
        module.validate(data)
        val result = JSONObject().put("format", "inknote.template").put("version", 1)
            .put("module", module.id).put("name", name.trim()).put("settings", data).toString()
        require(result.toByteArray().size <= LIMIT) { "模板不能超过 64 KB" }
        return result
    }

    companion object {
        const val LIMIT = 65536
        private val registered = listOf(A4Module, FreeModule, PlaneModule, PostModule)
        val modules = registered.associateBy { it.id }.also { require(it.size == registered.size) }
        fun decode(source: String): Preset {
            require(source.toByteArray().size <= LIMIT) { "模板超过 64 KB" }
            val parser = org.json.JSONTokener(source.removePrefix("\uFEFF"))
            val obj = parser.nextValue() as? JSONObject ?: error("请选择 .gnxt 文件")
            require(parser.nextClean() == '\u0000')
            obj.only("format", "version", "module", "name", "settings")
            require(obj.word("format") == "inknote.template" && obj.get("version") == 1) { "不支持的模板版本" }
            val module = modules[obj.word("module")] ?: error("请先安装对应模块或升级软件")
            return Preset(obj.word("name").trim(), module, obj.getJSONObject("settings")).also { it.encode() }
        }
    }
}

internal data class Ruling(
    val pattern: PagePattern = PagePattern.NONE,
    val spacingMm: Int = 8,
    val paper: Rgba = Rgba(255,255,255),
    val ink: Rgba = Rgba(154,198,236),
    val margin: Boolean = false,
    val stamp: Boolean = false,
) {
    fun asBackground(dpi: Int) = CanvasBackground(pattern, ink, PageSize.mmToPx(spacingMm.toDouble(), dpi), paper, margin)
    fun onSheet(old: ScrollPaper) = old.copy(pattern = pattern, spacingMm = spacingMm, paper = paper,
        ink = ink, margin = margin, stamp = stamp)
    fun onPage(dpi: Int) = PageStyle(pageColor = paper, template = pattern.id, patternColor = ink,
        spacing = PageSize.mmToPx(spacingMm.toDouble(), dpi))
    private fun Rgba.hex() = String.format(Locale.ROOT, "#%08X", toArgb())
    fun json(module: TemplateModule) = JSONObject().put("pattern", pattern.id).put("spacingMm", spacingMm)
        .put("paper", paper.hex()).put("ink", ink.hex()).apply {
            if (module != A4Module) put("margin", margin)
            if (module == FreeModule) put("stamp", stamp)
        }

    companion object {
        fun read(o: JSONObject): Ruling {
            val step = o.get("spacingMm")
            require(step is Int && step in 3..32) { "间距应为 3 到 32 毫米的整数" }
            fun color(k: String): Rgba {
                val text = o.word(k)
                require(Regex("#[a-fA-F0-9]{8}").matches(text)) { "颜色应为 #AARRGGBB" }
                return Rgba.fromArgb(text.drop(1).toLong(16).toInt())
            }
            val paper = color("paper")
            require(paper.a == 255) { "纸色必须不透明" }
            return Ruling(PagePattern.fromId(o.word("pattern")) ?: error("不支持该纹理"), step, paper,
                color("ink"), o.has("margin") && o.flag("margin"), o.has("stamp") && o.flag("stamp"))
        }
    }
}
