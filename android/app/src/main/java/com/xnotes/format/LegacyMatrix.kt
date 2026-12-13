package com.xnotes.format

import com.xnotes.core.geometry.Pt
import com.xnotes.core.model.*
import com.xnotes.core.pal.TextMeasurer
import com.xnotes.core.stroke.Sample
import com.xnotes.core.tools.Tool
import com.xnotes.core.tools.ToolConfig
import org.json.JSONArray
import org.json.JSONObject

/** Android 1.1 stored coordinates in a 595 x 842 view box, independent of screen density. */
internal object LegacyMatrix {
    fun preset(json: JSONObject?): MatrixGrid {
        if (json == null) return MatrixGrid()
        val names = json.getJSONArray("templates")
        val layers = json.getJSONArray("layers")
        return MatrixGrid(List(names.length()) { i ->
            MatrixTemplate(names.getString(i), List(layers.length()) { k -> MatrixLayer(layers.getString(k)) })
        })
    }

    fun upgrade(doc: Document, measurer: TextMeasurer) {
        val raw = doc.studyData ?: return
        if (!raw.startsWith("{\"kind\":\"matrix\"")) return
        val target = doc.pages.singleOrNull() ?: return
        if (target.items.isNotEmpty() || target.matrix != null) return
        // Build everything first. A partial import must never replace the old editor's source.
        val grid = runCatching {
            val data = JSONObject(raw)
            val p = data.optJSONObject("page") ?: return@runCatching preset(data.optJSONObject("preset"))
            val matrix = p.getJSONObject("ext").getJSONObject("matrix")
            val ts = matrix.getJSONArray("templates")
            val sx = target.width / 595.0
            val sy = target.height / 842.0
            fun ink(array: JSONArray): List<CanvasItem> = List(array.length()) { index ->
                val a = array.getJSONObject(index)
                val color = Rgba.fromArgb(android.graphics.Color.parseColor(a.getString("color")))
                if (a.has("text")) {
                    TextItem(Pt(a.getDouble("x") * sx, (a.getDouble("y") - 19) * sy),
                        text = a.getString("text"), rgba = color, pointSize = 24.0 * sx * 72.0 / doc.dpi,
                        measurer = measurer, autoWidth = true)
                } else {
                    val points = a.getJSONArray("points")
                    require(points.length() > 0)
                    val samples = List(points.length()) { k ->
                        val xy = points.getJSONArray(k)
                        Sample(xy.getDouble(0)*sx, xy.getDouble(1)*sy, 1.0)
                    }
                    Stroke(Tool.PEN, ToolConfig(baseWidth = 2.6*sx, pressureEnabled = false, rgba = color), samples)
                }
            }
            var active = -1
            val templates = List(ts.length()) { i ->
                val t = ts.getJSONObject(i)
                if (t.getString("id") == matrix.getString("active")) active = i
                val ls = t.getJSONArray("layers")
                var selected = -1
                val layers = List(ls.length()) { k ->
                    val l = ls.getJSONObject(k)
                    val id = l.getString("id")
                    if (id == t.getString("active")) selected = k
                    val marks = ink(l.getJSONArray("strokes"))
                    val live = if (id == matrix.getString("live")) ink(p.getJSONArray("annotations")) else emptyList()
                    MatrixLayer(l.getString("title"), l.optBoolean("locked"), marks + live)
                }
                MatrixTemplate(t.getString("title"), layers, selected)
            }
            require(ts.getJSONObject(active).getString("active") == matrix.getString("live"))
            MatrixGrid(templates, active)
        }.getOrNull() ?: return
        grid.applyTo(target)
        doc.studyData = null
    }
}
