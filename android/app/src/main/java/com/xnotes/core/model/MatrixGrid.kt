package com.xnotes.core.model

import com.xnotes.core.pal.TextMeasurer

data class MatrixLayer(val title: String = "图层 1", val pinned: Boolean = false, val ink: List<CanvasItem> = emptyList())
data class MatrixTemplate(
    val title: String = "模板 1",
    val layers: List<MatrixLayer> = listOf(MatrixLayer()),
    val active: Int = 0,
) {
    init { require(active in layers.indices) }
    fun replace(index: Int, next: MatrixLayer) = copy(layers = layers.toMutableList().also { it[index] = next })
}

/**
 * The live layer uses Page.items, so all native tools see precisely the editable objects.
 * Navigation stores shallow snapshots for history. Autosave and forks deep-copy the parked ink.
 */
data class MatrixGrid(val templates: List<MatrixTemplate> = listOf(MatrixTemplate()), val active: Int = 0) {
    init { require(active in templates.indices) }
    val template get() = templates[active]
    val layer get() = template.layers[template.active]

    private fun withTemplate(t: MatrixTemplate) = copy(templates = templates.toMutableList().also { it[active] = t })
    private fun withLayer(l: MatrixLayer) = withTemplate(template.replace(template.active, l))
    fun snapshot(page: Page) = withLayer(layer.copy(ink = page.items.toList()))
    fun applyTo(page: Page) {
        page.items.clear()
        page.items.addAll(layer.ink)
        page.matrix = withLayer(layer.copy(ink = emptyList()))
    }
    fun cloneInk(measurer: TextMeasurer) = copy(templates = templates.map { t ->
        t.copy(layers = t.layers.map { it.copy(ink = it.ink.deepCopyAll(measurer)) })
    })
    fun template(i: Int) = copy(active = i)
    fun layer(i: Int) = withTemplate(template.copy(active = i))
    fun pin() = withLayer(layer.copy(pinned = !layer.pinned))
    fun rename(horizontal: Boolean, name: String) = if (horizontal) withTemplate(template.copy(title = name.take(40)))
        else withLayer(layer.copy(title = name.take(40)))
    private fun next(prefix: String, names: List<String>): String {
        var n = 1
        while ("$prefix $n" in names) n++
        return "$prefix $n"
    }
    fun addLayer(): MatrixGrid {
        val list = template.layers + MatrixLayer(next("图层", template.layers.map { it.title }))
        return withTemplate(template.copy(layers = list, active = list.lastIndex))
    }
    fun addTemplate() = copy(templates = templates + MatrixTemplate(next("模板", templates.map { it.title })), active = templates.size)
    fun fork(measurer: TextMeasurer): MatrixGrid {
        val base = template.layers.filter { it.pinned }.map { it.copy(ink = it.ink.deepCopyAll(measurer)) }
        val branch = MatrixTemplate(template.title.take(39) + "′", base + MatrixLayer(if (base.isEmpty()) "图层 1" else "变体"), base.size)
        return copy(templates = templates.toMutableList().also { it.add(active + 1, branch) }, active = active + 1)
    }
    fun removeTemplate() = if (templates.size == 1) this else
        copy(templates = templates.toMutableList().also { it.removeAt(active) }, active = maxOf(0, active - 1))
    fun removeLayer() = if (template.layers.size == 1) this else
        withTemplate(template.copy(layers = template.layers.toMutableList().also { it.removeAt(template.active) }, active = maxOf(0, template.active - 1)))
    fun merge(): MatrixGrid {
        if (layer.pinned) return this
        val list = template.layers.toMutableList()
        val at = template.active
        val into = (at-1 downTo 0).firstOrNull { list[it].pinned } ?: list.indexOfLast { it.pinned }
        if (into < 0) return pin()
        list[into] = list[into].copy(ink = list[into].ink + layer.ink)
        list.removeAt(at)
        return withTemplate(template.copy(layers = list, active = if (at < into) into-1 else into))
    }
    fun move(horizontal: Boolean, delta: Int): MatrixGrid {
        val i = if (horizontal) active else template.active
        val to = i + delta
        if (horizontal && to in templates.indices)
            return copy(templates = templates.toMutableList().also { it.add(to, it.removeAt(i)) }, active = to)
        if (!horizontal && to in template.layers.indices)
            return withTemplate(template.copy(layers = template.layers.toMutableList().also { it.add(to, it.removeAt(i)) }, active = to))
        return this
    }
}
