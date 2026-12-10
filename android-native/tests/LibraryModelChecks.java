import io.inknote.nativeui.LibraryModel;

import java.util.List;

public final class LibraryModelChecks {
    public static void main(String[] args) {
        LibraryModel.Entry time = new LibraryModel.Entry("t", "课堂笔记", LibraryModel.Kind.TIME,
                "我的文件夹", "2 页", "ABC 公式", 30, 60, 70, true);
        LibraryModel.Entry pdf = new LibraryModel.Entry("p", "阅读", LibraryModel.Kind.READER,
                null, "5 页", "Chapter", 10, 80, 20, false);
        LibraryModel.Entry plain = new LibraryModel.Entry("n", "记录", LibraryModel.Kind.PLAIN,
                "我的文件夹", null, null, 90, 100, 0, false);
        List<LibraryModel.Entry> all = List.of(time, pdf, plain);

        expect(List.of(plain, pdf, time), LibraryModel.select(all, "all", "", LibraryModel.Sort.UPDATED));
        expect(List.of(time, pdf), LibraryModel.select(all, "recent", "", LibraryModel.Sort.UPDATED));
        expect(List.of(plain, time), LibraryModel.select(all, "folder:我的文件夹", "", LibraryModel.Sort.CREATED));
        expect(List.of(time), LibraryModel.select(all, "favorites", "", LibraryModel.Sort.UPDATED));
        expect(List.of(time), LibraryModel.select(all, "all", " ａｂｃ ", LibraryModel.Sort.UPDATED));
        expect(List.of(pdf), LibraryModel.select(all, "kind:READER", "chapter", LibraryModel.Sort.UPDATED));
        expect(List.of(), LibraryModel.select(all, "kind:READER", "公式", LibraryModel.Sort.UPDATED));
        expect(List.of(plain, time, pdf), LibraryModel.select(all, "all", "", LibraryModel.Sort.CREATED));
        System.out.println("8 library state checks passed");
    }

    private static void expect(List<LibraryModel.Entry> expected, List<LibraryModel.Entry> actual) {
        if (!expected.equals(actual)) {
            throw new AssertionError("Expected " + ids(expected) + ", got " + ids(actual));
        }
    }

    private static List<String> ids(List<LibraryModel.Entry> entries) {
        return entries.stream().map(entry -> entry.id).toList();
    }
}
