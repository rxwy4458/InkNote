package com.xnotes.modules

import com.xnotes.core.model.Document
import com.xnotes.core.model.StudyData
import org.json.JSONObject

internal object PostModule : TemplateModule {
    override val id = "discussion"
    override val title = "讨论帖"
    override val defaults get() = JSONObject().put("order", "top").put("starter", "")
    override fun validate(data: JSONObject) {
        data.only("order", "starter")
        require(data.word("order") in setOf("top", "newest"))
        require(data.word("starter").length <= 8000) { "主帖提纲不能超过 8000 字" }
    }
    override fun create(data: JSONObject, title: String, now: Long): Created {
        val doc = Document.blank()
        doc.created = now
        val topic = StudyData.newFile("discussion", title, now)
        topic.put("order", data.word("order"))
        topic.getJSONObject("draft").put("text", data.word("starter"))
        doc.studyData = topic.toString()
        return Created.Note(doc)
    }
}
