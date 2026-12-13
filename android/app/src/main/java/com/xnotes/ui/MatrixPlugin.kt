package com.xnotes.ui

import android.content.Context
import org.json.JSONObject

private fun matrixPrefs(context: Context) = context.getSharedPreferences("matrix-v1", Context.MODE_PRIVATE)
internal fun matrixDefaults(context: Context): com.xnotes.core.model.MatrixGrid {
    val preset = matrixPrefs(context).getString("preset", null)
    return com.xnotes.format.LegacyMatrix.preset(preset?.let { JSONObject(it) })
}

