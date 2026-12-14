package com.xnotes.modules

import com.xnotes.core.model.*
import com.xnotes.core.infinite.InfiniteDocument
import org.json.JSONObject

internal object A4Module : TemplateModule {
    override val id = "a4"
    override val title = "A4 笔记"
    override val defaults get() = Ruling(PagePattern.LINES).json(this)
    override fun validate(data: JSONObject) {
        data.only("ink","paper","spacingMm","pattern")
        Ruling.read(data)
    }
    override fun create(data: JSONObject, title: String, now: Long): Created {
        val doc = Document.blank()
        doc.created = now
        doc.style = Ruling.read(data).onPage(doc.dpi)
        return Created.Note(doc)
    }
}

internal object PlaneModule : TemplateModule {
    override val id = "infinite"
    override val title = "无限画布"
    override val defaults get() = Ruling(PagePattern.GRID, 5).json(this)
    override fun validate(data: JSONObject) {
        data.only("ink","paper","spacingMm","pattern","margin")
        Ruling.read(data)
    }
    override fun create(data: JSONObject, title: String, now: Long): Created {
        val doc = InfiniteDocument(created = now)
        doc.background = Ruling.read(data).asBackground(doc.dpi)
        return Created.Plane(doc)
    }
}
