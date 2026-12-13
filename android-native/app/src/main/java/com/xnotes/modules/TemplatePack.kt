package com.xnotes.modules

import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener

internal object TemplatePack {
    const val MAX = 100
    const val LIMIT = 4 * 1024 * 1024

    fun write(rows: List<Preset>): String {
        require(rows.size in 1..MAX) { "请选择 1 到 100 个模板" }
        if (rows.size == 1) return rows.single().encode()
        val list = JSONArray()
        rows.forEach { list.put(JSONObject(it.encode())) }
        val value = JSONObject().put("format","inknote.templates").put("version",1).put("templates",list).toString()
        require(value.toByteArray().size <= LIMIT) { "模板包超过 4 MB，请分批导出" }
        return value
    }

    fun read(raw: String): List<Preset> {
        require(raw.toByteArray().size <= LIMIT) { "文件超过 4 MB" }
        val parser = JSONTokener(raw.removePrefix("\uFEFF"))
        val root = parser.nextValue() as? JSONObject ?: error("请选择模板文件")
        require(parser.nextClean() == '\u0000')
        if (root.word("format") != "inknote.templates") return listOf(Preset.decode(raw))
        root.only("format","version","templates")
        require(root.get("version") == 1) { "模板包版本不兼容" }
        val rows = root.getJSONArray("templates")
        require(rows.length() in 1..MAX) { "一个包可包含 1 到 100 个模板" }
        return List(rows.length()) { Preset.decode(rows.getJSONObject(it).toString()) }
    }
}
