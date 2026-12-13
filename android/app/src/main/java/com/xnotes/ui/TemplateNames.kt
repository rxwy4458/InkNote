package com.xnotes.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import com.xnotes.R
import com.xnotes.platform.TemplateLibrary

/** Translate bundled names at display time. Never rewrite template bytes, keys or imported titles. */
@Composable
internal fun TemplateLibrary.Entry.displayName(): String {
    if (source != TemplateLibrary.Source.BUNDLED && source != TemplateLibrary.Source.BUILT_IN) return template.name
    val label = when (template.id) {
        "com.xnotes.dots" -> R.string.gn_paper_dots
        "xtemplate.examples.calligraphy" -> R.string.gn_paper_calligraphy
        "xtemplate.examples.cornell" -> R.string.gn_paper_cornell
        "xtemplate.examples.cover-almond-blossom" -> R.string.gn_paper_cover_almond_blossom
        "xtemplate.examples.cover-book-cloth" -> R.string.gn_paper_cover_book_cloth
        "xtemplate.examples.cover-bubble-net" -> R.string.gn_paper_cover_bubble_net
        "xtemplate.examples.cover-cosmic-cliffs" -> R.string.gn_paper_cover_cosmic_cliffs
        "xtemplate.examples.cover-earthrise" -> R.string.gn_paper_cover_earthrise
        "xtemplate.examples.cover-floe" -> R.string.gn_paper_cover_floe
        "goodnotesx.cover.classic-blue" -> R.string.gn_paper_classic_blue
        "goodnotesx.cover.kraft" -> R.string.gn_paper_kraft
        "goodnotesx.cover.midnight" -> R.string.gn_paper_midnight
        "goodnotesx.cover.sage" -> R.string.gn_paper_sage
        "goodnotesx.cover.terracotta" -> R.string.gn_paper_terracotta
        "xtemplate.examples.cover-kanagawa" -> R.string.gn_paper_cover_kanagawa
        "xtemplate.examples.cover-pine-forest" -> R.string.gn_paper_cover_pine_forest
        "xtemplate.examples.cover-saint-tropez" -> R.string.gn_paper_cover_saint_tropez
        "xtemplate.examples.cover-strawberry-thief" -> R.string.gn_paper_cover_strawberry_thief
        "xtemplate.examples.daily-planner" -> R.string.gn_paper_daily_planner
        "xtemplate.examples.dot-grid" -> R.string.gn_paper_dot_grid
        "xtemplate.examples.engineering" -> R.string.gn_paper_engineering
        "xtemplate.examples.guitar-tab" -> R.string.gn_paper_guitar_tab
        "goodnotesx.templates.habit-tracker" -> R.string.gn_paper_habit_tracker
        "xtemplate.examples.hexagons" -> R.string.gn_paper_hexagons
        "xtemplate.examples.isometric-dots" -> R.string.gn_paper_isometric_dots
        "xtemplate.examples.isometric" -> R.string.gn_paper_isometric
        "goodnotesx.templates.mizige" -> R.string.gn_paper_mizige
        "goodnotesx.templates.monthly-planner" -> R.string.gn_paper_monthly_planner
        "xtemplate.examples.musical-staves" -> R.string.gn_paper_musical_staves
        "xtemplate.examples.perspective" -> R.string.gn_paper_perspective
        "xtemplate.examples.pleading" -> R.string.gn_paper_pleading
        "xtemplate.examples.polar" -> R.string.gn_paper_polar
        "xtemplate.examples.primary-ruled" -> R.string.gn_paper_primary_ruled
        "xtemplate.examples.ruled" -> R.string.gn_paper_ruled
        "xtemplate.examples.semilog" -> R.string.gn_paper_semilog
        "xtemplate.examples.seyes" -> R.string.gn_paper_seyes
        "xtemplate.examples.storyboard" -> R.string.gn_paper_storyboard
        "goodnotesx.templates.tianzige" -> R.string.gn_paper_tianzige
        "xtemplate.examples.todo" -> R.string.gn_paper_todo
        "goodnotesx.templates.two-column" -> R.string.gn_paper_two_column
        "xtemplate.examples.weekly-planner" -> R.string.gn_paper_weekly_planner
        "com.xnotes.grid" -> R.string.gn_paper_grid
        "com.xnotes.lines" -> R.string.gn_paper_lines
        else -> return template.name
    }
    return stringResource(label)
}
