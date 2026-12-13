package com.xnotes.core.model

import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/** Shared on-disk contract with study/shell.js. A newly saved document is already usable offline. */
internal object StudyData {
    fun id(): String = UUID.randomUUID().toString()

    fun newFile(kind: String, title: String, now: Long): JSONObject {
        val obj = JSONObject().put("kind", kind).put("title", title).put("createdAt", now)
        when (kind) {
            "board" -> obj.put("width", 0).put("blocks", JSONArray()).put("ink", JSONArray())
                .put("ruling", "ruled").put("spacing", 28).put("margin", true).put("stamp", true)
            "discussion" -> {
                val page = JSONObject().put("id", id()).put("width", 595.28).put("height", 841.89)
                    .put("template", "blank").put("annotations", JSONArray()).put("sourceIndex", JSONObject.NULL)
                    .put("timeCanvas", true).put("canvasCreatedAt", now).put("discussionPost", true)
                    .put("comments", JSONArray()).put("nextFloorNumber", 1)
                obj.put("folder", "").put("pages", JSONArray().put(page)).put("draft", draft(page))
            }
            else -> error("未知笔记类型")
        }
        return obj
    }

    fun open(source: String, created: Long?): JSONObject {
        val doc = JSONObject(source)
        val kind = doc.getString("kind")
        if (doc.optBoolean("init") && !doc.has("blocks") && !doc.has("pages")) {
            return newFile(kind, doc.optString("title"), created ?: System.currentTimeMillis())
        }
        when (kind) {
            "board" -> {
                doc.getJSONArray("blocks")
                doc.getJSONArray("ink")
            }
            "discussion" -> {
                val page = doc.getJSONArray("pages").getJSONObject(0)
                val comments = page.getJSONArray("comments")
                var next = page.optInt("nextFloorNumber", 1).coerceAtLeast(1)
                for (i in 0 until comments.length()) {
                    val row = comments.getJSONObject(i)
                    if (row.isNull("parentId")) {
                        if (page.isNull("postId")) page.put("postId", row.getString("id"))
                        next = maxOf(next, row.optInt("floorNumber") + 1)
                    }
                }
                page.put("nextFloorNumber", next)
                if (doc.optJSONObject("draft") == null) doc.put("draft", draft(page))
            }
            else -> error("未知笔记类型")
        }
        return doc
    }

    fun draft(page: JSONObject): JSONObject = JSONObject()
        .put("pageId", page.getString("id")).put("parentId", JSONObject.NULL)
        .put("anchor", JSONObject().put("x", 46).put("y", 110)).put("annotationIds", JSONArray())
        .put("text", "").put("images", JSONArray())

    fun submit(doc: JSONObject, now: Long): String {
        val page = doc.getJSONArray("pages").getJSONObject(0)
        val comments = page.getJSONArray("comments")
        val draft = doc.getJSONObject("draft")
        val body = draft.optString("text").trim()
        val images = draft.optJSONArray("images") ?: JSONArray()
        require(body.isNotEmpty() || images.length() > 0) { "请输入内容或添加图片" }
        require(body.length <= 20000 && images.length() <= 12) { "每个楼层最多 20000 字、12 张图片" }
        fun lookup(key: String): JSONObject? {
            if (draft.isNull(key)) return null
            val id = draft.getString(key)
            for (i in 0 until comments.length()) {
                val item = comments.getJSONObject(i)
                if (item.getString("id") == id) return item
            }
            error("找不到对应的楼层")
        }
        val item = lookup("edit") ?: run {
            require(comments.length() < 5000) { "帖子已满" }
            val parent = lookup("parentId")
            val id = id()
            val node = JSONObject().put("id", id).put("createdAt", now)
                .put("parentId", parent?.getString("id") ?: JSONObject.NULL)
                .put("threadId", parent?.getString("threadId") ?: id)
            if (parent == null) {
                val floor = page.optInt("nextFloorNumber", 1)
                node.put("floorNumber", floor).put("anchor", JSONObject().put("x", 46).put("y", 110).put("annotationIds", JSONArray()))
                page.put("nextFloorNumber", floor + 1)
                if (page.isNull("postId")) page.put("postId", id)
            }
            comments.put(node)
            node
        }
        item.put("body", body).put("images", images).put("updatedAt", now)
        doc.put("draft", doc.remove("shelved") as? JSONObject ?: StudyData.draft(page))
        return item.getString("id")
    }

    fun fits(json: String): Boolean = json.length <= 20 * 1024 * 1024 &&
        (json.length <= 13 * 1024 * 1024 || json.toByteArray().size <= 40 * 1024 * 1024)
}
