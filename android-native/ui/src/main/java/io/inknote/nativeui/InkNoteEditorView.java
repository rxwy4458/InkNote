package io.inknote.nativeui;

import static io.inknote.nativeui.InkNoteStyle.FILL;
import static io.inknote.nativeui.InkNoteStyle.WRAP;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;

import java.util.List;
import java.util.Objects;
import java.util.EnumMap;

/** Android view hierarchy for the InkNote editor, with a host-owned native ink surface. */
public final class InkNoteEditorView extends LinearLayout {
    public enum Tool {
        PEN("画笔", 0xE150, 5, 80), MARKER("荧光笔", 0xE6D1, 60, 350),
        ERASER("橡皮擦", 0xE6D0, 60, 600), TEXT("文字", 0xE262, 100, 480),
        RECT("矩形", 0xEB54, 5, 80), LASSO("套索", 0xEB03, 5, 80),
        HAND("拖动浏览", 0xE925, 5, 80), COMMENT("批注", 0xE0B9, 5, 80);

        final String name;
        final int icon;
        final int minSize;
        final int maxSize;

        Tool(String name, int icon, int minSize, int maxSize) {
            this.name = name;
            this.icon = icon;
            this.minSize = minSize;
            this.maxSize = maxSize;
        }
    }

    public enum Dock {
        BOTTOM("底部"), TOP("顶部"), LEFT("左侧"), RIGHT("右侧");

        final String label;

        Dock(String label) {
            this.label = label;
        }
    }

    public enum Command {
        LIBRARY, UNDO, REDO, ADD_DATE, SEARCH, EXPORT, SPLIT, MORE, PREVIOUS, NEXT,
        PAGE_PICKER, ZOOM_IN, ZOOM_OUT, FIT_PAGE, ADD_PAGE, ADD_TEMPLATE, FORK_TEMPLATE,
        ADD_LAYER, MERGE_LAYER
    }

    public interface Actions {
        void command(Command command);
        void selectTool(Tool tool);
        void chooseColor(int color);
        void chooseWidth(float width);
        void changeDock(Dock dock);
        void openTab(String id);
        void openPage(int index);
        void selectTemplate(String id);
        void selectLayer(String id);
        void layerMenu(String id, View anchor);
    }

    public static final class Tab {
        public final String id;
        public final String title;

        public Tab(String id, String title) {
            this.id = id;
            this.title = title;
        }
    }

    public static final class Thumbnail {
        public final String title;
        public final Bitmap bitmap;

        public Thumbnail(String title, Bitmap bitmap) {
            this.title = title;
            this.bitmap = bitmap;
        }
    }

    public static final class Variant {
        public final String id;
        public final String title;
        public final boolean active;
        public final boolean locked;

        public Variant(String id, String title, boolean active, boolean locked) {
            this.id = id;
            this.title = title;
            this.active = active;
            this.locked = locked;
        }
    }

    private static final int[] PEN_COLORS = {
            0xFF1F1F1F, 0xFF1A73E8, 0xFFD93025, 0xFF188038, 0xFF9334E6, 0xFFE37400
    };
    private static final int[] MARKER_COLORS = {0xFFFDD663, 0xFF81C995, 0xFF8AB4F8, 0xFFF6AEA9};

    private final InkNoteStyle skin;
    private final Actions actions;
    private final LinearLayout tabs;
    private final LinearLayout pageList;
    private final FrameLayout stage;
    private final FrameLayout surface;
    private final TextView counter;
    private final TextView zoom;
    private final EnumMap<Command, View> commandButtons = new EnumMap<>(Command.class);
    private LinearLayout toolbar;
    private View toolbarPanel;
    private SeekBar sizeSlider;
    private LinearLayout templates;
    private LinearLayout layers;
    private Dock dock = Dock.BOTTOM;
    private Tool tool = Tool.PEN;
    private int color = PEN_COLORS[0];
    private float width = 2.3f;

    public InkNoteEditorView(Context context, Actions actions) {
        super(context);
        this.actions = Objects.requireNonNull(actions);
        skin = new InkNoteStyle(context);
        setOrientation(VERTICAL);
        setBackgroundColor(skin.container);

        LinearLayout top = skin.row();
        skin.pad(top, 8, 0, 12, 0);
        command(top, Command.LIBRARY, 0xE5C4, "返回笔记库");
        HorizontalScrollView tabStrip = new HorizontalScrollView(context);
        tabStrip.setHorizontalScrollBarEnabled(false);
        tabs = skin.row();
        tabStrip.addView(tabs, new HorizontalScrollView.LayoutParams(WRAP, FILL));
        top.addView(tabStrip, skin.line(0, 56, 1));
        command(top, Command.UNDO, 0xE166, "撤销");
        command(top, Command.REDO, 0xE15A, "重做");
        command(top, Command.ADD_DATE, 0xEF85, "插入日期和时间");
        command(top, Command.SEARCH, 0xE8B6, "查找");
        command(top, Command.SPLIT, 0xE949, "分屏");
        command(top, Command.EXPORT, 0xE171, "导出");
        command(top, Command.MORE, 0xE5D4, "页面与笔记");
        addView(top, skin.line(FILL, 64));

        LinearLayout body = skin.row();
        body.setGravity(Gravity.TOP);
        skin.pad(body, 0, 0, 12, 12);
        addView(body, skin.line(FILL, 0, 1));
        LinearLayout side = skin.column();
        body.addView(side, skin.line(176, FILL));
        TextView pageHeading = skin.text("全部页面", 13, skin.onSurface, 600);
        skin.pad(pageHeading, 16, 0, 16, 0);
        pageHeading.setGravity(Gravity.CENTER_VERTICAL);
        side.addView(pageHeading, skin.line(FILL, 48));
        ScrollView pageScroll = new ScrollView(context);
        pageScroll.setVerticalScrollBarEnabled(false);
        pageList = skin.column();
        skin.pad(pageList, 12, 0, 12, 8);
        pageScroll.addView(pageList, new ScrollView.LayoutParams(FILL, WRAP));
        side.addView(pageScroll, skin.line(FILL, 0, 1));
        LinearLayout pageBottom = skin.row();
        skin.pad(pageBottom, 12, 8, 12, 8);
        command(pageBottom, Command.ADD_PAGE, 0xE145, "添加页面");
        side.addView(pageBottom, skin.line(FILL, 56));

        stage = new FrameLayout(context);
        stage.setBackground(skin.round(skin.high, 28));
        stage.setClipToOutline(true);
        body.addView(stage, skin.line(0, FILL, 1));
        surface = new FrameLayout(context);
        stage.addView(surface, new FrameLayout.LayoutParams(FILL, FILL));

        LinearLayout controls = skin.row();
        controls.setBackground(skin.round(skin.lowest, 24));
        skin.pad(controls, 4, 0, 4, 0);
        command(controls, Command.PREVIOUS, 0xE408, "上一页");
        counter = skin.text("", 14, skin.onSurface, 600);
        counter.setGravity(Gravity.CENTER);
        counter.setContentDescription("页码");
        counter.setOnClickListener(ignored -> actions.command(Command.PAGE_PICKER));
        controls.addView(counter, skin.line(52, 40));
        command(controls, Command.NEXT, 0xE409, "下一页");
        command(controls, Command.ZOOM_OUT, 0xE15B, "缩小");
        zoom = skin.text("", 14, skin.onSurface, 600);
        zoom.setGravity(Gravity.CENTER);
        controls.addView(zoom, skin.line(52, 40));
        command(controls, Command.ZOOM_IN, 0xE145, "放大");
        command(controls, Command.FIT_PAGE, 0xEA10, "适合页面");
        FrameLayout.LayoutParams topRight = new FrameLayout.LayoutParams(WRAP, skin.dp(44),
                Gravity.TOP | Gravity.END);
        topRight.topMargin = skin.dp(16);
        topRight.setMarginEnd(skin.dp(16));
        stage.addView(controls, topRight);
        renderToolbar();
    }

    /** The supplied view receives pen events directly from Android. */
    public void setInkSurface(View nativeSurface) {
        Objects.requireNonNull(nativeSurface);
        if (nativeSurface.getParent() == surface) return;
        if (nativeSurface.getParent() != null) {
            throw new IllegalArgumentException("The ink surface already has a parent");
        }
        surface.removeAllViews();
        surface.addView(nativeSurface, new FrameLayout.LayoutParams(FILL, FILL));
    }

    public void setTabs(List<Tab> documents, String activeId) {
        tabs.removeAllViews();
        for (Tab entry : documents) {
            boolean active = entry.id.equals(activeId);
            TextView chip = labelButton(entry.title,
                    active ? skin.onSecondaryContainer : skin.onSurfaceVariant,
                    active ? skin.secondaryContainer : Color.TRANSPARENT, 20,
                    () -> actions.openTab(entry.id));
            chip.setSelected(active);
            tabs.addView(chip, skin.line(WRAP, 40));
            skin.gap(tabs, 4, 1);
        }
    }

    public void setPages(List<Thumbnail> pages, int activeIndex, int zoomPercent) {
        setPageWindow(pages, 0, activeIndex, pages.size());
        setZoomPercent(zoomPercent);
    }

    public void setZoomPercent(int zoomPercent) {
        zoom.setText(zoomPercent + "%");
    }

    public void setCommandEnabled(Command command, boolean enabled) {
        View button = commandButtons.get(command);
        if (button != null) {
            button.setEnabled(enabled);
            button.setAlpha(enabled ? 1f : .36f);
        }
    }

    public void setPageWindow(List<Thumbnail> pages, int first, int activeIndex, int total) {
        counter.setText(pages.isEmpty() ? "" : (activeIndex + 1) + " / " + total);
        pageList.removeAllViews();
        for (int i = 0; i < pages.size(); i++) {
            Thumbnail thumbnail = pages.get(i);
            int index = first + i;
            LinearLayout card = skin.column();
            skin.pad(card, 8, 8, 8, 8);
            card.setBackground(skin.ripple(index == activeIndex ? skin.secondaryContainer : Color.TRANSPARENT, 16));
            card.setSelected(index == activeIndex);
            ImageView image = new ImageView(getContext());
            image.setImageBitmap(thumbnail.bitmap);
            image.setScaleType(ImageView.ScaleType.FIT_CENTER);
            image.setBackground(skin.round(Color.WHITE, 4));
            card.addView(image, skin.line(FILL, 128));
            skin.gap(card, 1, 6);
            card.addView(skin.text((index + 1) + " · " + thumbnail.title, 12, skin.onSurface, 500));
            card.setFocusable(true);
            card.setOnClickListener(ignored -> actions.openPage(index));
            pageList.addView(card, skin.line(FILL, WRAP));
        }
    }

    public void setTool(Tool selected, int color, float width) {
        Objects.requireNonNull(selected);
        boolean styleChanged = tool != selected || this.color != color;
        tool = selected;
        this.color = color;
        this.width = width;
        if (styleChanged) renderToolbar();
        else sizeSlider.setProgress(Math.round(width * 10));
    }

    public void setDock(Dock dock) {
        this.dock = Objects.requireNonNull(dock);
        renderToolbar();
        if (templates != null) placeMatrixBars();
    }

    public void setMatrix(List<Variant> templateItems, List<Variant> layerItems) {
        if (templates != null) stage.removeView(templates);
        if (layers != null) stage.removeView(layers);
        templates = null;
        layers = null;
        if (templateItems.isEmpty() || layerItems.isEmpty()) return;

        templates = skin.row();
        layers = skin.column();
        for (LinearLayout bar : new LinearLayout[]{templates, layers}) {
            skin.pad(bar, 6, 6, 6, 6);
            bar.setBackground(skin.round(skin.lowest, 24));
            bar.setElevation(skin.dp(2));
            stage.addView(bar);
        }
        templates.addView(skin.icon(0xE8EB, 20, skin.primary), skin.line(32, 40));
        HorizontalScrollView templateScroll = new HorizontalScrollView(getContext());
        templateScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout list = skin.row();
        for (Variant item : templateItems) {
            list.addView(variant(item, false), skin.line(36, 46));
            skin.gap(list, 5, 1);
        }
        templateScroll.addView(list, new HorizontalScrollView.LayoutParams(WRAP, WRAP));
        templates.addView(templateScroll, skin.line(192, 46));
        command(templates, Command.ADD_TEMPLATE, 0xE145, "新建模板");
        command(templates, Command.FORK_TEMPLATE, 0xE02E, "克隆分叉当前模板");

        layers.addView(skin.icon(0xE53B, 20, skin.primary), skin.line(FILL, 34));
        ScrollView layerScroll = new ScrollView(getContext());
        layerScroll.setVerticalScrollBarEnabled(false);
        LinearLayout layerList = skin.column();
        for (Variant item : layerItems) {
            layerList.addView(variant(item, true), skin.line(FILL, 46));
            skin.gap(layerList, 1, 5);
        }
        layerScroll.addView(layerList, new ScrollView.LayoutParams(FILL, WRAP));
        layers.addView(layerScroll, skin.line(FILL, Math.min(240, layerItems.size() * 51)));
        command(layers, Command.ADD_LAYER, 0xE145, "新建图层");
        command(layers, Command.MERGE_LAYER, 0xE5DB, "合并至锁定层");
        placeMatrixBars();
    }

    private TextView variant(Variant item, boolean isLayer) {
        int blue = 0xFF1A73E8;
        int gold = 0xFFF4B400;
        int outline = item.locked ? gold : item.active ? blue : skin.outlineVariant;
        TextView badge = skin.text(item.title, 11, item.active ? blue : 0xFF34313A, 600);
        badge.setGravity(Gravity.CENTER);
        badge.setMaxLines(2);
        GradientDrawable paper = skin.round(Color.WHITE, 7);
        paper.setStroke(skin.dp(item.active || item.locked ? 2 : 1), outline);
        badge.setBackground(paper);
        badge.setContentDescription(item.locked ? item.title + "，已锁定" : item.title);
        badge.setSelected(item.active);
        badge.setOnClickListener(ignored -> {
            if (isLayer) actions.selectLayer(item.id);
            else actions.selectTemplate(item.id);
        });
        if (isLayer) badge.setOnLongClickListener(anchor -> {
            actions.layerMenu(item.id, anchor);
            return true;
        });
        return badge;
    }

    private void placeMatrixBars() {
        FrameLayout.LayoutParams top = new FrameLayout.LayoutParams(WRAP, WRAP,
                Gravity.START | (dock == Dock.TOP ? Gravity.BOTTOM : Gravity.TOP));
        top.setMarginStart(skin.dp(dock == Dock.LEFT ? 92 : 16));
        top.topMargin = skin.dp(16);
        top.bottomMargin = skin.dp(dock == Dock.BOTTOM ? 96 : 16);
        templates.setLayoutParams(top);
        FrameLayout.LayoutParams side = new FrameLayout.LayoutParams(skin.dp(54), WRAP,
                Gravity.CENTER_VERTICAL | (dock == Dock.RIGHT ? Gravity.START : Gravity.END));
        side.setMarginStart(skin.dp(16));
        side.setMarginEnd(skin.dp(16));
        layers.setLayoutParams(side);
    }

    private void renderToolbar() {
        int oldX = toolbarPanel == null ? 0 : toolbarPanel.getScrollX();
        int oldY = toolbarPanel == null ? 0 : toolbarPanel.getScrollY();
        if (toolbarPanel != null) stage.removeView(toolbarPanel);
        boolean vertical = dock == Dock.LEFT || dock == Dock.RIGHT;
        toolbar = vertical ? skin.column() : skin.row();
        toolbar.setGravity(Gravity.CENTER);
        skin.pad(toolbar, vertical ? 8 : 10, vertical ? 4 : 0, vertical ? 8 : 10, vertical ? 10 : 0);
        toolbar.setBackground(skin.round(skin.lowest, 32));
        toolbar.setElevation(skin.dp(4));
        TextView handle = skin.icon(0xE945, 24, skin.onSurfaceVariant);
        handle.setContentDescription("移动工具栏");
        handle.setOnClickListener(this::dockMenu);
        handle.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
        toolbar.addView(handle, skin.line(vertical ? 48 : 30, vertical ? 24 : 48));

        for (Tool entry : Tool.values()) {
            boolean active = tool == entry;
            TextView button = skin.iconButton(entry.icon, entry.name, active ? skin.onPrimary : skin.onSurface,
                    active ? skin.primary : Color.TRANSPARENT, active ? 16 : 24,
                    () -> actions.selectTool(entry));
            button.setSelected(active);
            int w = vertical ? 48 : active ? 64 : 44;
            int h = vertical ? active ? 56 : 42 : 48;
            toolbar.addView(button, skin.line(w, h));
        }
        palette(vertical);

        SeekBar size = new SeekBar(getContext());
        size.setMin(tool.minSize);
        size.setMax(tool.maxSize);
        size.setProgress(Math.round(width * 10));
        size.setContentDescription("笔迹粗细");
        size.setProgressTintList(android.content.res.ColorStateList.valueOf(skin.primary));
        size.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int value, boolean user) {
                if (user) actions.chooseWidth(value / 10f);
            }
            @Override public void onStartTrackingTouch(SeekBar bar) { }
            @Override public void onStopTrackingTouch(SeekBar bar) { }
        });
        toolbar.addView(size, skin.line(vertical ? 48 : 94, 40));
        sizeSlider = size;

        int gravity = dock == Dock.TOP ? Gravity.TOP | Gravity.CENTER_HORIZONTAL
                : dock == Dock.BOTTOM ? Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL
                : Gravity.CENTER_VERTICAL | (dock == Dock.LEFT ? Gravity.START : Gravity.END);
        FrameLayout.LayoutParams position = new FrameLayout.LayoutParams(WRAP,
                vertical ? WRAP : skin.dp(64), gravity);
        position.topMargin = skin.dp(16);
        position.bottomMargin = skin.dp(20);
        position.setMarginStart(skin.dp(12));
        position.setMarginEnd(skin.dp(12));
        if (vertical) {
            ScrollView scroll = new ScrollView(getContext());
            scroll.setVerticalScrollBarEnabled(false);
            scroll.addView(toolbar, new ScrollView.LayoutParams(WRAP, WRAP));
            toolbarPanel = scroll;
        } else {
            HorizontalScrollView scroll = new HorizontalScrollView(getContext());
            scroll.setHorizontalScrollBarEnabled(false);
            scroll.addView(toolbar, new HorizontalScrollView.LayoutParams(WRAP, FILL));
            toolbarPanel = scroll;
        }
        View panel = toolbarPanel;
        stage.addView(panel, position);
        panel.post(() -> panel.scrollTo(oldX, oldY));
    }

    private void palette(boolean vertical) {
        if (tool == Tool.ERASER || tool == Tool.HAND || tool == Tool.LASSO) return;
        int[] colors = tool == Tool.MARKER ? MARKER_COLORS : PEN_COLORS;
        LinearLayout panel = vertical ? skin.column() : skin.row();
        for (int i = 0; i < colors.length; i += vertical ? 2 : colors.length) {
            LinearLayout row = skin.row();
            int end = Math.min(colors.length, i + (vertical ? 2 : colors.length));
            for (int j = i; j < end; j++) {
                int swatch = colors[j];
                View dot = new View(getContext());
                GradientDrawable circle = skin.round(swatch, 12);
                if (color == swatch) circle.setStroke(skin.dp(2), skin.outlineVariant);
                dot.setBackground(circle);
                dot.setSelected(color == swatch);
                dot.setContentDescription(String.format(java.util.Locale.ROOT, "颜色 #%06X", swatch & 0xFFFFFF));
                dot.setOnClickListener(ignored -> actions.chooseColor(swatch));
                LayoutParams spacing = skin.line(18, 18);
                spacing.setMargins(skin.dp(3), skin.dp(3), skin.dp(3), skin.dp(3));
                row.addView(dot, spacing);
            }
            panel.addView(row);
        }
        toolbar.addView(panel);
    }

    private void dockMenu(View anchor) {
        PopupMenu menu = new PopupMenu(getContext(), anchor);
        Dock[] positions = Dock.values();
        for (int i = 0; i < positions.length; i++) menu.getMenu().add(0, i, i, positions[i].label);
        menu.setOnMenuItemClickListener(item -> {
            Dock next = positions[item.getItemId()];
            setDock(next);
            actions.changeDock(next);
            return true;
        });
        menu.show();
    }

    private void command(LinearLayout bar, Command command, int icon, String label) {
        TextView button = skin.iconButton(icon, label, skin.onSurfaceVariant, Color.TRANSPARENT, 20,
                () -> actions.command(command));
        bar.addView(button, skin.line(40, 40));
        commandButtons.put(command, button);
    }

    private TextView labelButton(String title, int foreground, int background, int radius, Runnable run) {
        TextView label = skin.text(title, 14, foreground, 600);
        label.setGravity(Gravity.CENTER);
        skin.pad(label, 16, 0, 16, 0);
        label.setBackground(skin.ripple(background, radius));
        label.setFocusable(true);
        label.setOnClickListener(ignored -> run.run());
        return label;
    }
}
