package io.inknote.nativeui;

import static io.inknote.nativeui.InkNoteStyle.FILL;
import static io.inknote.nativeui.InkNoteStyle.WRAP;

import android.content.Context;
import android.graphics.Color;
import android.text.Editable;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ScrollView;
import android.widget.TextView;

import java.text.DateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/** Native Android library screen. The host owns documents and handles document actions. */
public final class InkNoteLibraryView extends LinearLayout {
    public interface Actions {
        void create(LibraryModel.Kind kind, String folder);
        void createFolder();
        void open(LibraryModel.Entry entry);
        void documentMenu(LibraryModel.Entry entry, View anchor);
        void importDocument();
        void openLibraryFolder();
        void openAppearance();
        void openHelp();
        void openSettings();
    }

    private final InkNoteStyle skin;
    private final Actions actions;
    private final LinearLayout sidebar;
    private final LinearLayout navigation;
    private final LinearLayout content;
    private List<LibraryModel.Entry> entries = new ArrayList<>();
    private List<String> folders = new ArrayList<>();
    private String section = "all";
    private String query = "";
    private LibraryModel.Sort sort = LibraryModel.Sort.UPDATED;
    private boolean list;

    public InkNoteLibraryView(Context context, Actions actions) {
        super(context);
        this.actions = Objects.requireNonNull(actions);
        skin = new InkNoteStyle(context);
        setBackgroundColor(skin.container);
        setOrientation(HORIZONTAL);

        sidebar = skin.column();
        addView(sidebar, skin.line(272, FILL));
        LinearLayout brand = skin.row();
        skin.pad(brand, 24, 0, 24, 0);
        ImageView logo = new ImageView(context);
        logo.setImageResource(R.drawable.inknote_logo);
        brand.addView(logo, skin.line(32, 32));
        skin.gap(brand, 12, 1);
        brand.addView(skin.text("墨页", 22, skin.onSurface, 500));
        sidebar.addView(brand, skin.line(FILL, 72));

        LinearLayout newRow = skin.row();
        skin.pad(newRow, 12, 0, 12, 16);
        TextView create = pill("新建", skin.onPrimaryContainer, skin.primaryContainer);
        create.setTextSize(16);
        create.setElevation(skin.dp(3));
        create.setOnClickListener(this::newMenu);
        newRow.addView(create, skin.line(114, 64));
        sidebar.addView(newRow, skin.line(FILL, WRAP));

        ScrollView drawer = new ScrollView(context);
        drawer.setVerticalScrollBarEnabled(false);
        navigation = skin.column();
        skin.pad(navigation, 12, 0, 12, 12);
        drawer.addView(navigation, new ScrollView.LayoutParams(FILL, WRAP));
        sidebar.addView(drawer, skin.line(FILL, 0, 1));

        LinearLayout storage = skin.column();
        storage.setBackground(skin.round(skin.low, 24));
        skin.pad(storage, 16, 14, 16, 14);
        storage.addView(skin.text("本机存储", 14, skin.onSurface, 600));
        TextView libraryFolder = pill("笔记库文件夹", skin.primary, skin.high);
        libraryFolder.setOnClickListener(ignored -> actions.openLibraryFolder());
        skin.gap(storage, 1, 8);
        storage.addView(libraryFolder, skin.line(FILL, 42));
        LayoutParams storageParams = skin.line(FILL, WRAP);
        storageParams.setMargins(skin.dp(12), skin.dp(8), skin.dp(12), skin.dp(16));
        sidebar.addView(storage, storageParams);

        LinearLayout library = skin.column();
        addView(library, skin.line(0, FILL, 1));
        library.addView(top(context), skin.line(FILL, 80));
        ScrollView scroll = new ScrollView(context);
        scroll.setFillViewport(true);
        scroll.setBackground(skin.round(skin.surface, 32));
        scroll.setClipToOutline(true);
        content = skin.column();
        scroll.addView(content, new ScrollView.LayoutParams(FILL, WRAP));
        LayoutParams scrollParams = skin.line(FILL, 0, 1);
        scrollParams.setMarginEnd(skin.dp(16));
        scrollParams.bottomMargin = skin.dp(16);
        library.addView(scroll, scrollParams);
        renderNavigation();
        renderContent();
    }

    public void setLibrary(List<LibraryModel.Entry> documents, List<String> folderNames) {
        entries = new ArrayList<>(documents);
        folders = new ArrayList<>(folderNames);
        if (section.startsWith("folder:") && !folders.contains(section.substring(7))) {
            section = "all";
        }
        renderNavigation();
        renderContent();
    }

    @Override
    protected void onSizeChanged(int width, int height, int oldWidth, int oldHeight) {
        super.onSizeChanged(width, height, oldWidth, oldHeight);
        if (width > 0 && width != oldWidth) {
            sidebar.getLayoutParams().width = Math.min(skin.dp(272), Math.round(width * .37f));
            sidebar.requestLayout();
            renderContent();
        }
    }

    private LinearLayout top(Context context) {
        LinearLayout row = skin.row();
        skin.pad(row, 4, 0, 16, 0);
        LinearLayout search = skin.row();
        skin.pad(search, 18, 0, 12, 0);
        search.setBackground(skin.round(skin.high, 28));
        search.addView(skin.icon(0xE8B6, 24, skin.onSurfaceVariant), skin.line(24, 32));
        skin.gap(search, 14, 1);
        EditText field = new EditText(context);
        field.setSingleLine();
        field.setTextSize(16);
        field.setTextColor(skin.onSurface);
        field.setHintTextColor(skin.onSurfaceVariant);
        field.setHint("搜索笔记标题和内容");
        field.setBackgroundColor(Color.TRANSPARENT);
        skin.pad(field, 0, 0, 0, 0);
        field.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence text, int start, int count, int after) { }
            @Override public void onTextChanged(CharSequence text, int start, int before, int count) {
                query = text.toString();
                renderContent();
            }
            @Override public void afterTextChanged(Editable text) { }
        });
        search.addView(field, skin.line(0, FILL, 1));
        row.addView(search, skin.line(0, 56, 1));
        skin.gap(row, 4, 1);
        topAction(row, 0xE3B7, "配色与外观", actions::openAppearance);
        topAction(row, 0xE2C6, "导入", actions::importDocument);
        topAction(row, 0xE887, "帮助", actions::openHelp);
        topAction(row, 0xE8B8, "设置", actions::openSettings);
        return row;
    }

    private void topAction(LinearLayout row, int glyph, String name, Runnable action) {
        row.addView(skin.iconButton(glyph, name, skin.onSurfaceVariant, Color.TRANSPARENT,
                20, action), skin.line(40, 44));
    }

    private TextView pill(String label, int foreground, int background) {
        TextView button = skin.text(label, 14, foreground, 600);
        button.setGravity(Gravity.CENTER);
        skin.pad(button, 16, 0, 16, 0);
        button.setBackground(skin.ripple(background, 20));
        button.setFocusable(true);
        return button;
    }

    private void renderNavigation() {
        navigation.removeAllViews();
        nav("all", "全部笔记", 0xE88A);
        nav("recent", "最近打开", 0xE28E);
        nav("favorites", "已收藏", 0xE838);
        group("分类", false);
        for (LibraryModel.Kind kind : LibraryModel.Kind.values()) {
            nav("kind:" + kind.name(), kind.title, kind.icon);
        }
        group("文件夹", true);
        for (String folder : folders) {
            nav("folder:" + folder, folder, 0xE2C7);
        }
    }

    private void group(String title, boolean addFolder) {
        LinearLayout header = skin.row();
        skin.pad(header, 16, 10, 4, 0);
        header.addView(skin.text(title, 14, skin.onSurfaceVariant, 600));
        skin.filler(header);
        if (addFolder) {
            topAction(header, 0xE145, "新建文件夹", actions::createFolder);
        }
        navigation.addView(header, skin.line(FILL, 44));
    }

    private void nav(String id, String title, int icon) {
        boolean active = id.equals(section);
        int color = active ? skin.onSecondaryContainer : skin.onSurfaceVariant;
        LinearLayout row = skin.row();
        row.setBackground(skin.ripple(active ? skin.secondaryContainer : Color.TRANSPARENT, 26));
        skin.pad(row, 16, 0, 20, 0);
        row.addView(skin.icon(icon, 24, color), skin.line(24, 28));
        skin.gap(row, 14, 1);
        TextView label = skin.text(title, 14, color, active ? 700 : 500);
        label.setSingleLine(true);
        label.setEllipsize(TextUtils.TruncateAt.END);
        row.addView(label, skin.line(0, WRAP, 1));
        row.setSelected(active);
        row.setFocusable(true);
        row.setOnClickListener(ignored -> {
            section = id;
            renderNavigation();
            renderContent();
        });
        navigation.addView(row, skin.line(FILL, 52));
        skin.gap(navigation, 1, 2);
    }

    private void renderContent() {
        content.removeAllViews();
        int width = getWidth() - sidebar.getLayoutParams().width;
        int margin = width > skin.dp(810) || width <= 0 ? 44 : 22;
        skin.pad(content, margin, 40, margin, 56);
        boolean home = "all".equals(section) && query.trim().isEmpty();
        if (home) {
            String date = DateFormat.getDateInstance(DateFormat.LONG, Locale.SIMPLIFIED_CHINESE)
                    .format(new Date());
            content.addView(skin.text(date, 16, skin.onSurfaceVariant, 500));
            skin.gap(content, 1, 6);
            content.addView(skin.text(greeting(), 57, skin.primary, 600));
            skin.gap(content, 1, 28);
            tiles(width);
        } else {
            String title = query.trim().isEmpty() ? sectionName() : "搜索结果";
            content.addView(skin.text(title, 36, skin.onSurface, 500));
        }

        List<LibraryModel.Entry> visible = LibraryModel.select(entries, section, query, sort);
        skin.gap(content, 1, 38);
        controls(home ? "最近的笔记" : sectionName(), visible.size());
        skin.gap(content, 1, 16);
        if (visible.isEmpty()) {
            String heading = query.trim().isEmpty() ? "从一页纸开始" : "没有找到匹配的笔记";
            content.addView(skin.text(heading, 22, skin.onSurface, 500));
            return;
        }
        int available = Math.max(0, width - skin.dp(16 + 2 * margin));
        int columns = list ? 1 : Math.max(1, (available + skin.dp(16)) / skin.dp(248));
        for (int index = 0; index < visible.size(); index += columns) {
            LinearLayout row = skin.row();
            row.setGravity(Gravity.TOP);
            for (int column = 0; column < columns; column++) {
                int itemIndex = index + column;
                View card = itemIndex < visible.size() ? card(visible.get(itemIndex)) : new View(getContext());
                LayoutParams params = skin.line(0, WRAP, 1);
                params.setMarginEnd(column + 1 < columns ? skin.dp(16) : 0);
                row.addView(card, params);
            }
            content.addView(row, skin.line(FILL, WRAP));
            skin.gap(content, 1, 16);
        }
    }

    private String sectionName() {
        if (section.startsWith("folder:")) return section.substring(7);
        if (section.startsWith("kind:")) return LibraryModel.Kind.valueOf(section.substring(5)).title;
        if ("recent".equals(section)) return "最近打开";
        if ("favorites".equals(section)) return "已收藏";
        return "全部笔记";
    }

    private static String greeting() {
        int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        if (hour < 5) return "夜深了";
        if (hour < 9) return "早上好";
        if (hour < 12) return "上午好";
        if (hour < 14) return "中午好";
        if (hour < 18) return "下午好";
        return "晚上好";
    }

    private void tiles(int width) {
        LibraryModel.Kind[] kinds = LibraryModel.Kind.values();
        int columns = width >= skin.dp(1040) || width == 0 ? 5 : width >= skin.dp(640) ? 3 : 2;
        for (int start = 0; start < kinds.length; start += columns) {
            LinearLayout row = skin.row();
            for (int i = 0; i < columns; i++) {
                LayoutParams params = skin.line(0, 80, 1);
                params.setMarginEnd(i + 1 < columns ? skin.dp(12) : 0);
                row.addView(start + i < kinds.length ? tile(kinds[start + i]) : new View(getContext()), params);
            }
            content.addView(row, skin.line(FILL, WRAP));
            if (start + columns < kinds.length) skin.gap(content, 1, 12);
        }
    }

    private View tile(LibraryModel.Kind kind) {
        int background = skin.highest;
        int foreground = skin.onSurface;
        switch (kind) {
            case TIME: background = skin.primary; foreground = skin.onPrimary; break;
            case PLAIN: background = skin.secondaryContainer; foreground = skin.onSecondaryContainer; break;
            case MATRIX: foreground = skin.primary; break;
            case DISCUSSION: background = skin.tertiaryContainer; foreground = skin.onTertiaryContainer; break;
            default: break;
        }
        LinearLayout row = skin.row();
        row.setBackground(skin.ripple(background, 40));
        skin.pad(row, 14, 0, 14, 0);
        TextView emblem = skin.icon(kind.icon, 26, foreground);
        emblem.setBackground(skin.round((foreground & 0x00ffffff) | 0x22000000, 26));
        row.addView(emblem, skin.line(52, 52));
        skin.gap(row, 10, 1);
        LinearLayout labels = skin.column();
        String title = kind.title;
        switch (kind) {
            case MATRIX: title = "二维模板"; break;
            case DISCUSSION: title = "发帖子"; break;
            case READER: title = "导入阅读"; break;
            default: break;
        }
        labels.addView(skin.text(title, 16, foreground, 600));
        TextView subtitle = skin.text(kind.subtitle, 12.5f, foreground, 400);
        subtitle.setSingleLine(true);
        subtitle.setEllipsize(TextUtils.TruncateAt.END);
        labels.addView(subtitle);
        row.addView(labels, skin.line(0, WRAP, 1));
        row.setFocusable(true);
        row.setOnClickListener(ignored -> create(kind));
        return row;
    }

    private void controls(String title, int count) {
        LinearLayout row = skin.row();
        TextView heading = skin.text(title, 22, skin.onSurface, 500);
        heading.setSingleLine(true);
        heading.setEllipsize(TextUtils.TruncateAt.END);
        row.addView(heading, skin.line(0, WRAP, 1));
        TextView total = skin.text(count + " 项", 14, skin.onSurfaceVariant, 500);
        row.addView(total, skin.line(WRAP, WRAP));
        skin.gap(row, 10, 1);
        TextView sorting = pill(sort.label, skin.onSurface, skin.high);
        sorting.setOnClickListener(anchor -> {
            PopupMenu menu = new PopupMenu(getContext(), anchor);
            LibraryModel.Sort[] modes = LibraryModel.Sort.values();
            for (int i = 0; i < modes.length; i++) menu.getMenu().add(0, i, i, modes[i].label);
            menu.setOnMenuItemClickListener(item -> {
                sort = modes[item.getItemId()];
                renderContent();
                return true;
            });
            menu.show();
        });
        row.addView(sorting, skin.line(WRAP, 40));
        skin.gap(row, 4, 1);
        for (boolean showList : new boolean[]{false, true}) {
            boolean selected = showList == list;
            TextView toggle = skin.iconButton(showList ? 0xE8EF : 0xE9B0,
                    showList ? "列表视图" : "网格视图", selected ? skin.onPrimary : skin.onSurfaceVariant,
                    selected ? skin.primary : skin.high, 20, () -> {
                        list = showList;
                        renderContent();
                    });
            toggle.setSelected(selected);
            row.addView(toggle, skin.line(44, 40));
        }
        content.addView(row, skin.line(FILL, 48));
    }

    private View card(LibraryModel.Entry entry) {
        LinearLayout card = list ? skin.row() : skin.column();
        card.setBackground(skin.ripple(skin.container, 28));
        skin.pad(card, 8, 8, 8, 8);
        FrameLayout preview = new FrameLayout(getContext());
        preview.setBackground(skin.round(skin.secondaryContainer, 22));
        TextView artwork = skin.icon(entry.kind.icon, list ? 28 : 46, skin.primary);
        FrameLayout.LayoutParams center = new FrameLayout.LayoutParams(WRAP, WRAP, Gravity.CENTER);
        preview.addView(artwork, center);
        card.addView(preview, skin.line(list ? 74 : FILL, list ? 52 : 132));
        LinearLayout info = skin.row();
        skin.pad(info, 8, 4, 0, 0);
        LinearLayout labels = skin.column();
        TextView title = skin.text(entry.title, 16, skin.onSurface, 600);
        title.setSingleLine(true);
        title.setEllipsize(TextUtils.TruncateAt.END);
        labels.addView(title);
        String metadata = entry.kind.title + " · " + entry.details + " · "
                + (entry.folder.isEmpty() ? "未分类" : entry.folder);
        TextView detail = skin.text(metadata, 12, skin.onSurfaceVariant, 500);
        detail.setSingleLine(true);
        detail.setEllipsize(TextUtils.TruncateAt.END);
        labels.addView(detail);
        info.addView(labels, skin.line(0, WRAP, 1));
        TextView menu = skin.iconButton(0xE5D4, entry.title + " 的更多操作", skin.onSurfaceVariant,
                Color.TRANSPARENT, 20, () -> actions.documentMenu(entry, info));
        info.addView(menu, skin.line(40, 48));
        card.addView(info, list ? skin.line(0, WRAP, 1) : skin.line(FILL, WRAP));
        card.setOnClickListener(ignored -> actions.open(entry));
        card.setFocusable(true);
        return card;
    }

    private void newMenu(View anchor) {
        PopupMenu menu = new PopupMenu(getContext(), anchor);
        LibraryModel.Kind[] kinds = LibraryModel.Kind.values();
        for (int i = 0; i < kinds.length; i++) {
            String label = kinds[i] == LibraryModel.Kind.READER ? "导入阅读" : kinds[i].title;
            menu.getMenu().add(0, i, i, label);
        }
        menu.setOnMenuItemClickListener(item -> {
            create(kinds[item.getItemId()]);
            return true;
        });
        menu.show();
    }

    private void create(LibraryModel.Kind kind) {
        if (kind == LibraryModel.Kind.READER) actions.importDocument();
        else actions.create(kind, section.startsWith("folder:") ? section.substring(7) : "");
    }
}
