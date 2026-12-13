package com.xnotes.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.xnotes.R
import com.xnotes.settings.ExplorerSortKey
import com.xnotes.settings.ExplorerView
import com.xnotes.ui.icons.XnotesIcons
import com.xnotes.ui.theme.LocalPalette
import com.xnotes.ui.theme.toComposeColor

@Composable
internal fun LibraryTitle(title: String) {
    Text(
        title, color = LocalPalette.current.text.toComposeColor(), fontWeight = FontWeight.Bold,
        fontSize = 24.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
}

/** Common sort choices stay visible on tablets. The options menu also offers creation date and size. */
@Composable
internal fun LibrarySort(view: ExplorerView, onChange: (ExplorerView) -> Unit) {
    val palette = LocalPalette.current
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        for (key in listOf(ExplorerSortKey.MODIFIED, ExplorerSortKey.NAME)) {
            val active = view.sortKey == key
            val tint = (if (active) palette.accent else palette.textDim).toComposeColor()
            Row(
                Modifier.clip(RoundedCornerShape(8.dp))
                    .then(if (active) Modifier.background(tint.copy(alpha = 0.10f)) else Modifier)
                    .semantics { selected = active }
                    .clickable(role = Role.Button) { onChange(view.sortedByKey(key)) }
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Text(stringResource(if (key == ExplorerSortKey.MODIFIED) R.string.gn_date else R.string.gn_title),
                    color = tint, fontWeight = FontWeight.Medium, fontSize = 14.sp)
                if (active) Icon(if (view.descending) XnotesIcons.arrowDown else XnotesIcons.arrowUp,
                    directionLabel(key, view.descending), tint = tint, modifier = Modifier.size(14.dp))
            }
        }
    }
}
