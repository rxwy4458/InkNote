package io.inknote.nativeui;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

final class InkNoteStyle {
    static final int FILL = LinearLayout.LayoutParams.MATCH_PARENT;
    static final int WRAP = LinearLayout.LayoutParams.WRAP_CONTENT;

    final Context context;
    final int primary;
    final int onPrimary;
    final int primaryContainer;
    final int onPrimaryContainer;
    final int secondaryContainer;
    final int onSecondaryContainer;
    final int tertiaryContainer;
    final int onTertiaryContainer;
    final int surface;
    final int lowest;
    final int low;
    final int container;
    final int high;
    final int highest;
    final int onSurface;
    final int onSurfaceVariant;
    final int outlineVariant;

    private final Typeface sans;
    private final Typeface symbols;

    InkNoteStyle(Context context) {
        this.context = context;
        primary = color(R.color.inknote_primary);
        onPrimary = color(R.color.inknote_on_primary);
        primaryContainer = color(R.color.inknote_primary_container);
        onPrimaryContainer = color(R.color.inknote_on_primary_container);
        secondaryContainer = color(R.color.inknote_secondary_container);
        onSecondaryContainer = color(R.color.inknote_on_secondary_container);
        tertiaryContainer = color(R.color.inknote_tertiary_container);
        onTertiaryContainer = color(R.color.inknote_on_tertiary_container);
        surface = color(R.color.inknote_surface);
        lowest = color(R.color.inknote_surface_container_lowest);
        low = color(R.color.inknote_surface_container_low);
        container = color(R.color.inknote_surface_container);
        high = color(R.color.inknote_surface_container_high);
        highest = color(R.color.inknote_surface_container_highest);
        onSurface = color(R.color.inknote_on_surface);
        onSurfaceVariant = color(R.color.inknote_on_surface_variant);
        outlineVariant = color(R.color.inknote_outline_variant);
        sans = context.getResources().getFont(R.font.inknote_sans);
        symbols = context.getResources().getFont(R.font.inknote_symbols);
    }

    private int color(int id) {
        return context.getColor(id);
    }

    int dp(float size) {
        return Math.round(size * context.getResources().getDisplayMetrics().density);
    }

    LinearLayout row() {
        LinearLayout row = new LinearLayout(context);
        row.setGravity(Gravity.CENTER_VERTICAL);
        return row;
    }

    LinearLayout column() {
        LinearLayout column = new LinearLayout(context);
        column.setOrientation(LinearLayout.VERTICAL);
        return column;
    }

    TextView text(CharSequence value, float size, int color, int weight) {
        TextView label = new TextView(context);
        label.setText(value);
        label.setTextSize(size);
        label.setTextColor(color);
        label.setIncludeFontPadding(false);
        label.setTypeface(Typeface.create(sans, weight, false));
        return label;
    }

    TextView icon(int codePoint, float size, int color) {
        TextView icon = text(new String(Character.toChars(codePoint)), size, color, 400);
        icon.setTypeface(symbols);
        icon.setGravity(Gravity.CENTER);
        icon.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        return icon;
    }

    TextView iconButton(int codePoint, String label, int foreground, int background,
                        float radius, Runnable action) {
        TextView button = icon(codePoint, 24, foreground);
        button.setContentDescription(label);
        button.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        button.setTooltipText(label);
        button.setBackground(ripple(background, radius));
        button.setFocusable(true);
        button.setOnClickListener(ignored -> action.run());
        return button;
    }

    GradientDrawable round(int color, float corner) {
        GradientDrawable background = new GradientDrawable();
        background.setColor(color);
        background.setCornerRadius(dp(corner));
        return background;
    }

    RippleDrawable ripple(int color, float corner) {
        int ripple = (onSurface & 0x00ffffff) | 0x22000000;
        return new RippleDrawable(ColorStateList.valueOf(ripple), round(color, corner),
                round(Color.WHITE, corner));
    }

    void pad(View view, float left, float top, float right, float bottom) {
        view.setPaddingRelative(dp(left), dp(top), dp(right), dp(bottom));
    }

    LinearLayout.LayoutParams line(int width, int height, float weight) {
        return new LinearLayout.LayoutParams(width < 0 ? width : dp(width),
                height < 0 ? height : dp(height), weight);
    }

    LinearLayout.LayoutParams line(int width, int height) {
        return line(width, height, 0);
    }

    void gap(LinearLayout parent, int width, int height) {
        parent.addView(new View(context), line(width, height));
    }

    void filler(LinearLayout row) {
        row.addView(new View(context), line(0, 1, 1));
    }
}
