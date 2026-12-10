package io.inknote.tablet;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import io.inknote.nativeui.LibraryModel;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

final class Notes extends SQLiteOpenHelper {
    record Doc(String id, String title, LibraryModel.Kind kind, String folder, long created, long updated,
               long opened, boolean starred, boolean trashed, int pageCount, String pdf) {
        boolean isPdf() { return !pdf.isEmpty(); }
    }

    record Page(int position, String title, long created, String paper, String drawing, boolean bookmark) { }

    private final File media;

    Notes(Context context) {
        super(context, "inknote-tablet.db", null, 1);
        media = new File(context.getFilesDir(), "notes-media");
        if (!media.isDirectory() && !media.mkdirs()) throw new IllegalStateException("无法创建本地笔记目录");
    }

    @Override public void onConfigure(SQLiteDatabase database) {
        database.setForeignKeyConstraintsEnabled(true);
    }

    @Override public void onCreate(SQLiteDatabase database) {
        database.execSQL("CREATE TABLE folders (name TEXT PRIMARY KEY NOT NULL)");
        database.execSQL("CREATE TABLE documents (id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, "
                + "kind TEXT NOT NULL, folder TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, "
                + "opened INTEGER NOT NULL DEFAULT 0, starred INTEGER NOT NULL DEFAULT 0, "
                + "trashed INTEGER NOT NULL DEFAULT 0, page_count INTEGER NOT NULL, pdf TEXT NOT NULL)");
        database.execSQL("CREATE TABLE pages (note_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, "
                + "position INTEGER NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL, paper TEXT NOT NULL, "
                + "drawing TEXT NOT NULL DEFAULT '', extracted_text TEXT NOT NULL DEFAULT '', "
                + "bookmark INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(note_id,position))");
    }

    @Override public void onUpgrade(SQLiteDatabase database, int from, int to) {
        throw new IllegalStateException("未定义的笔记数据库升级 " + from + " → " + to);
    }

    List<String> folders() {
        List<String> result = new ArrayList<>();
        try (Cursor cursor = getReadableDatabase().query("folders", new String[]{"name"},
                null, null, null, null, "name")) {
            while (cursor.moveToNext()) result.add(cursor.getString(0));
        }
        return result;
    }

    boolean folder(String title) {
        ContentValues values = new ContentValues();
        values.put("name", title);
        return getWritableDatabase().insertWithOnConflict("folders", null, values, SQLiteDatabase.CONFLICT_IGNORE) >= 0;
    }

    List<LibraryModel.Entry> list(boolean trashed) {
        List<LibraryModel.Entry> entries = new ArrayList<>();
        try (Cursor cursor = getReadableDatabase().rawQuery("SELECT d.*, COALESCE((SELECT "
                + "group_concat(p.title || ' ' || p.extracted_text, ' ') FROM pages p WHERE p.note_id=d.id),'') AS summary "
                + "FROM documents d WHERE d.trashed=?", new String[]{trashed ? "1" : "0"})) {
            while (cursor.moveToNext()) {
                Doc doc = from(cursor);
                entries.add(new LibraryModel.Entry(doc.id(), doc.title(), doc.kind(), doc.folder(),
                        doc.pageCount() + " 页", cursor.getString(cursor.getColumnIndexOrThrow("summary")),
                        doc.created(), doc.updated(), doc.opened(), doc.starred()));
            }
        }
        return entries;
    }

    Doc doc(String id) {
        try (Cursor cursor = getReadableDatabase().query("documents", null, "id=?", new String[]{id},
                null, null, null)) {
            return cursor.moveToFirst() ? from(cursor) : null;
        }
    }

    private static Doc from(Cursor cursor) {
        return new Doc(string(cursor, "id"), string(cursor, "title"), LibraryModel.Kind.valueOf(string(cursor, "kind")),
                string(cursor, "folder"), number(cursor, "created"), number(cursor, "updated"), number(cursor, "opened"),
                number(cursor, "starred") != 0, number(cursor, "trashed") != 0,
                (int) number(cursor, "page_count"), string(cursor, "pdf"));
    }

    private static String string(Cursor cursor, String column) {
        return cursor.getString(cursor.getColumnIndexOrThrow(column));
    }

    private static long number(Cursor cursor, String column) {
        return cursor.getLong(cursor.getColumnIndexOrThrow(column));
    }

    String create(String title, LibraryModel.Kind kind, String folder, String paper, String pdf, int pages) {
        if (pages < 1) throw new IllegalArgumentException("文档至少应有一页");
        String id = UUID.randomUUID().toString();
        long time = System.currentTimeMillis();
        ContentValues values = new ContentValues();
        values.put("id", id);
        values.put("title", title);
        values.put("kind", kind.name());
        values.put("folder", folder);
        values.put("created", time);
        values.put("updated", time);
        values.put("opened", time);
        values.put("page_count", pages);
        values.put("pdf", pdf);
        SQLiteDatabase database = getWritableDatabase();
        database.beginTransaction();
        try {
            database.insertOrThrow("documents", null, values);
            for (int i = 0; i < pages; i++) insertPage(database, id, i, paper, time);
            database.setTransactionSuccessful();
        } finally {
            database.endTransaction();
        }
        return id;
    }

    private static void insertPage(SQLiteDatabase database, String id, int position, String paper, long time) {
        ContentValues values = new ContentValues();
        values.put("note_id", id);
        values.put("position", position);
        values.put("title", "第 " + (position + 1) + " 页");
        values.put("paper", paper);
        values.put("created", time);
        database.insertOrThrow("pages", null, values);
    }

    int addPage(Doc doc, String paper) {
        SQLiteDatabase database = getWritableDatabase();
        database.beginTransaction();
        try {
            long time = System.currentTimeMillis();
            Doc current = doc(doc.id());
            if (current == null || current.isPdf()) throw new IllegalArgumentException("这个文档不支持加页");
            int position = current.pageCount();
            insertPage(database, doc.id(), position, paper, time);
            ContentValues values = new ContentValues();
            values.put("page_count", position + 1);
            values.put("updated", time);
            database.update("documents", values, "id=?", new String[]{doc.id()});
            database.setTransactionSuccessful();
            return position;
        } finally {
            database.endTransaction();
        }
    }

    List<Page> pages(String id) {
        List<Page> pages = new ArrayList<>();
        try (Cursor c = getReadableDatabase().query("pages",
                new String[]{"position", "title", "created", "paper", "bookmark"}, "note_id=?",
                new String[]{id}, null, null, "position")) {
            while (c.moveToNext()) pages.add(new Page(c.getInt(0), c.getString(1), c.getLong(2),
                    c.getString(3), "", c.getInt(4) != 0));
        }
        return pages;
    }

    Page page(String id, int position) {
        try (Cursor c = getReadableDatabase().query("pages", null, "note_id=? AND position=?",
                new String[]{id, String.valueOf(position)}, null, null, null)) {
            if (!c.moveToFirst()) throw new IllegalArgumentException("页面已删除");
            return new Page(position, string(c, "title"), number(c, "created"), string(c, "paper"),
                    string(c, "drawing"), number(c, "bookmark") != 0);
        }
    }

    void saveDrawing(String id, int position, PageDrawing drawing) throws org.json.JSONException {
        ContentValues values = new ContentValues();
        values.put("drawing", drawing.encode());
        values.put("extracted_text", drawing.searchableText());
        updatePage(id, position, values);
    }

    void updatePage(String id, int position, ContentValues values) {
        SQLiteDatabase database = getWritableDatabase();
        database.beginTransaction();
        try {
            if (database.update("pages", values, "note_id=? AND position=?",
                    new String[]{id, String.valueOf(position)}) > 0) {
                ContentValues touched = new ContentValues();
                touched.put("updated", System.currentTimeMillis());
                database.update("documents", touched, "id=?", new String[]{id});
            }
            database.setTransactionSuccessful();
        } finally {
            database.endTransaction();
        }
    }

    void update(String id, ContentValues values) {
        getWritableDatabase().update("documents", values, "id=?", new String[]{id});
    }

    void delete(Doc doc) {
        getWritableDatabase().delete("documents", "id=?", new String[]{doc.id()});
        File audio = new File(media, doc.id());
        File[] files = audio.listFiles();
        if (files != null) for (File file : files) file.delete();
        audio.delete();
        if (doc.isPdf()) pdf(doc).delete();
    }

    File newPdf() {
        return new File(media, UUID.randomUUID() + ".pdf");
    }

    File pdf(Doc doc) {
        return new File(media, doc.pdf());
    }

    File audio(Doc doc) {
        File folder = new File(media, doc.id());
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IllegalStateException("无法创建音频目录");
        return folder;
    }
}
