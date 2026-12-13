package com.xnotes.core.tools

import com.xnotes.core.model.Rgba

/** The preset ink colours (spec 04 §4). Ink colour is global across stroke tools. */
object InkPalette {
    private fun hex(rgb: Int) = Rgba((rgb shr 16) and 0xFF, (rgb shr 8) and 0xFF, rgb and 0xFF, 255)

    /** The toolbar swatches on dark chrome: crisp white, sky blue, coral red, mint green, and amber first. */
    val dark = listOf(
        hex(0xF5F5F7), hex(0x5AC8FA), hex(0xFF6961), hex(0x4CD964), hex(0xFFD60A),
        hex(0xBF5AF2), hex(0xFF9F0A), hex(0x64D2FF), hex(0xFF6B9A), hex(0x7DF4EA),
        hex(0xA893FF), hex(0x8E8E93), hex(0xC69C6D), hex(0x5E7CE2), hex(0x1C1C1E),
    )

    /** The same slots on light chrome: Goodnotes 6 classic jet black, Apple blue, crimson, forest green, and amber first. */
    val light = listOf(
        hex(0x1C1C1E), hex(0x007AFF), hex(0xE53935), hex(0x2E8B57), hex(0xE68A00),
        hex(0x7C3AED), hex(0xEA580C), hex(0x0284C7), hex(0xD6336C), hex(0x0D9488),
        hex(0x4F46E5), hex(0x64748B), hex(0x8B5A2E), hex(0x1D3557), hex(0xF8FAFC),
    )

    /** Marker slots are independent of the pen, including when the appearance changes. */
    val markers = listOf(
        hex(0xFFFF69), hex(0xFFB3D7), hex(0x99EFBB), hex(0x99DFFF), hex(0xD4B6FF),
        hex(0xFFBD77), hex(0xFFA5A5), hex(0xBEF470), hex(0x76E8DB), hex(0xB2C3FF),
        hex(0xF09BFF), hex(0xFFE372), hex(0x88E5F3), hex(0xFCBBA7), hex(0xC3D1DE),
    )

    val DEFAULT = light[0]

    /** What a stroke, tape or shape saved without a colour has always loaded as; pinned, it must not follow [DEFAULT]. */
    val LEGACY = Rgba(0, 230, 118, 255)

    /** The one swatch set before light and dark had their own, to tell an untouched set from an edited one. */
    val legacyPresets = listOf(
        LEGACY, hex(0xECECEC), hex(0xFF5C5C), hex(0xFFC740), hex(0x58C4FF), hex(0xC786FF), hex(0x808080),
        hex(0xFF913C), hex(0xFF69B4), hex(0x4678FF), hex(0xBEF03C), hex(0x00BEB4), hex(0xA06E46), hex(0x283C8C), hex(0x141414),
    )

    /** Most swatches the toolbar can show; one per preset. */
    val MAX_SWATCHES = dark.size
}
