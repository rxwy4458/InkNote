package io.inknote.nativeui;

import java.text.Collator;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

public final class LibraryModel {
    public enum Kind {
        TIME("时间画布", "自动记录日期和时间", 0xE192),
        PLAIN("普通画布", "可手动插入日期", 0xE746),
        MATRIX("二维模板画布", "模板 × 图层，滑动对比", 0xE53B),
        DISCUSSION("帖子与评论", "多楼层逐层回复", 0xE0BF),
        READER("阅读", "PDF · EPUB · TXT", 0xE666);

        public final String title;
        public final String subtitle;
        public final int icon;

        Kind(String title, String subtitle, int icon) {
            this.title = title;
            this.subtitle = subtitle;
            this.icon = icon;
        }
    }

    public enum Sort {
        UPDATED("最近编辑"), CREATED("创建时间"), TITLE("名称");

        public final String label;

        Sort(String label) {
            this.label = label;
        }
    }

    public static final class Entry {
        public final String id;
        public final String title;
        public final Kind kind;
        public final String folder;
        public final String details;
        public final String searchableText;
        public final long createdAt;
        public final long updatedAt;
        public final long openedAt;
        public final boolean starred;

        public Entry(String id, String title, Kind kind, String folder, String details,
                     String searchableText, long createdAt, long updatedAt, long openedAt,
                     boolean starred) {
            this.id = Objects.requireNonNull(id);
            this.title = Objects.requireNonNull(title);
            this.kind = Objects.requireNonNull(kind);
            this.folder = folder == null ? "" : folder;
            this.details = details == null ? "" : details;
            this.searchableText = searchableText == null ? "" : searchableText;
            this.createdAt = createdAt;
            this.updatedAt = updatedAt;
            this.openedAt = openedAt;
            this.starred = starred;
        }
    }

    private LibraryModel() {
    }

    public static List<Entry> select(List<Entry> entries, String section, String query, Sort sort) {
        String needle = normalize(query).trim();
        List<Entry> visible = new ArrayList<>();
        for (Entry entry : entries) {
            if (!inSection(entry, section)) {
                continue;
            }
            if (needle.isEmpty() || searchable(entry).contains(needle)) {
                visible.add(entry);
            }
        }
        Comparator<Entry> byDate = Comparator.comparingLong(entry -> entry.updatedAt);
        if (sort == Sort.CREATED) {
            byDate = Comparator.comparingLong(entry -> entry.createdAt);
        } else if ("recent".equals(section)) {
            byDate = Comparator.comparingLong(entry -> entry.openedAt);
        }
        Comparator<Entry> order = byDate.reversed();
        if (sort == Sort.TITLE) {
            Collator collator = Collator.getInstance(Locale.SIMPLIFIED_CHINESE);
            order = Comparator.comparing(entry -> entry.title, collator);
        }
        visible.sort(order.thenComparing(entry -> entry.id));
        return visible;
    }

    public static boolean inSection(Entry entry, String section) {
        if (section.startsWith("folder:")) {
            return section.substring("folder:".length()).equals(entry.folder);
        }
        if (section.startsWith("kind:")) {
            return section.substring("kind:".length()).equals(entry.kind.name());
        }
        switch (section) {
            case "recent": return entry.openedAt > 0;
            case "favorites": return entry.starred;
            default: return true;
        }
    }

    private static String searchable(Entry entry) {
        return normalize(entry.title + '\n' + entry.folder + '\n' + entry.searchableText);
    }

    private static String normalize(String value) {
        return Normalizer.normalize(value, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
    }
}
