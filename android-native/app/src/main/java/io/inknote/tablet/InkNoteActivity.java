package io.inknote.tablet;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.RectF;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import io.inknote.nativeui.InkNoteEditorView;
import io.inknote.nativeui.InkNoteLibraryView;
import io.inknote.nativeui.LibraryModel;

import java.io.File;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

public final class InkNoteActivity extends Activity implements InkNoteLibraryView.Actions,
        InkNoteEditorView.Actions, InkPaper.Actions {
    private static final int OPEN_PDF = 31;
    private static final int OPEN_AUDIO = 32;
    private static final int SAVE_PDF = 33;
    private static final int RECORD_PERMISSION = 34;
    private static final String[] PAPERS = {"blank", "lined", "grid", "dot"};
    private static final String[] PAPER_LABELS = {"空白纸", "横线纸", "方格纸", "点阵纸"};

    private final ExecutorService storageExecutor = Executors.newSingleThreadExecutor();
    private final LinkedHashSet<String> openTabs = new LinkedHashSet<>();
    private final ArrayDeque<PageDrawing> undo = new ArrayDeque<>();
    private final ArrayDeque<PageDrawing> redo = new ArrayDeque<>();
    private Notes notes;
    private FrameLayout root;
    private InkNoteEditorView editor;
    private InkPaper ink;
    private Notes.Doc doc;
    private Notes.Page page;
    private Bitmap pdf;
    private PageDrawing drawing;
    private int pagePosition;
    private int pageRequest;
    private InkNoteEditorView.Tool tool = InkNoteEditorView.Tool.PEN;
    private InkNoteEditorView.Dock dock = InkNoteEditorView.Dock.BOTTOM;
    private int color = 0xFF1F1F1F;
    private float width = 2.3f;
    private boolean penOnly;
    private boolean trash;
    private String mediaTarget;
    private MediaRecorder recorder;
    private File recording;
    private AlertDialog playingDialog;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        notes = new Notes(this);
        penOnly = getPreferences(MODE_PRIVATE).getBoolean("penOnly", false);
        String placement = getPreferences(MODE_PRIVATE).getString("dock", InkNoteEditorView.Dock.BOTTOM.name());
        try {
            dock = InkNoteEditorView.Dock.valueOf(placement);
        } catch (IllegalArgumentException ignored) {
            dock = InkNoteEditorView.Dock.BOTTOM;
        }
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(io.inknote.nativeui.R.color.inknote_surface_container));
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    this::back);
        }
        if (state != null) mediaTarget = state.getString("mediaTarget");
        String previous = state == null ? null : state.getString("doc");
        Notes.Doc saved = previous == null ? null : notes.doc(previous);
        if (saved == null || saved.trashed()) showLibrary(false);
        else showEditor(saved, state.getInt("page", 0));
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (doc != null) {
            state.putString("doc", doc.id());
            state.putInt("page", pagePosition);
        }
        state.putString("mediaTarget", mediaTarget);
    }

    @Override public void onBackPressed() { back(); }

    private void back() {
        if (editor != null || trash) showLibrary(false);
        else finish();
    }

    @Override protected void onStop() {
        super.onStop();
        if (recorder != null) finishRecording(false);
        if (playingDialog != null) playingDialog.dismiss();
    }

    @Override protected void onDestroy() {
        super.onDestroy();
        storageExecutor.execute(notes::close);
        storageExecutor.shutdown();
    }

    private void replace(View content) {
        root.removeAllViews();
        root.addView(content, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
    }

    private void showLibrary(boolean trash) {
        if (recorder != null) finishRecording(false);
        this.trash = trash;
        pageRequest++;
        editor = null;
        ink = null;
        page = null;
        pdf = null;
        drawing = null;
        doc = null;
        InkNoteLibraryView library = new InkNoteLibraryView(this, this);
        library.setLibrary(notes.list(trash), notes.folders());
        replace(library);
        if (trash) toast("废纸篓");
    }

    @Override public void create(LibraryModel.Kind kind, String folder) {
        if (trash) {
            showLibrary(false);
            return;
        }
        if (kind == LibraryModel.Kind.READER) { importDocument(); return; }
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setHint("笔记名称");
        input.setText(kind.title);
        input.selectAll();
        LinearLayout sheet = column();
        sheet.addView(input);
        android.widget.Spinner paper = new android.widget.Spinner(this);
        paper.setContentDescription("纸张模板");
        android.widget.ArrayAdapter<String> types = new android.widget.ArrayAdapter<>(this,
                android.R.layout.simple_spinner_dropdown_item, PAPER_LABELS);
        paper.setAdapter(types);
        paper.setSelection(3);
        sheet.addView(paper);
        new AlertDialog.Builder(this).setTitle("新建 · " + kind.title).setView(sheet)
                .setNegativeButton("取消", null).setPositiveButton("创建", (dialog, which) -> {
                    String title = input.getText().toString().trim();
                    if (title.isEmpty()) title = kind.title;
                    String id = notes.create(title, kind, folder, PAPERS[paper.getSelectedItemPosition()], "", 1);
                    showEditor(notes.doc(id), 0);
                }).show();
    }

    @Override public void createFolder() {
        prompt("新建文件夹", "文件夹名称", "", false, name -> {
            if (name.trim().isEmpty()) return;
            if (!notes.folder(name.trim())) toast("此文件夹已存在");
            showLibrary(trash);
        });
    }

    @Override public void open(LibraryModel.Entry entry) {
        Notes.Doc selected = notes.doc(entry.id);
        if (selected == null) return;
        if (selected.trashed()) {
            new AlertDialog.Builder(this).setTitle(selected.title()).setMessage("恢复这份笔记？")
                    .setNegativeButton("取消", null).setPositiveButton("恢复", (dialog, which) -> {
                        ContentValues values = new ContentValues();
                        values.put("trashed", 0);
                        notes.update(selected.id(), values);
                        showLibrary(true);
                    }).show();
            return;
        }
        showEditor(selected, 0);
    }

    @Override public void documentMenu(LibraryModel.Entry entry, View anchor) {
        Notes.Doc selected = notes.doc(entry.id);
        if (selected == null) return;
        PopupMenu menu = new PopupMenu(this, anchor);
        if (selected.trashed()) {
            menu.getMenu().add(0, 1, 0, "恢复");
            menu.getMenu().add(0, 2, 1, "永久删除");
            menu.setOnMenuItemClickListener(item -> {
                if (item.getItemId() == 1) open(entry);
                else new AlertDialog.Builder(this).setTitle("永久删除笔记")
                        .setMessage(selected.title()).setNegativeButton("取消", null)
                        .setPositiveButton("删除", (dialog, which) -> {
                            notes.delete(selected);
                            showLibrary(true);
                        }).show();
                return true;
            });
        } else {
            menu.getMenu().add(0, 1, 0, "重命名");
            menu.getMenu().add(0, 2, 1, selected.starred() ? "取消收藏" : "收藏");
            menu.getMenu().add(0, 3, 2, "移动到文件夹");
            menu.getMenu().add(0, 4, 3, "移到废纸篓");
            menu.setOnMenuItemClickListener(item -> {
                switch (item.getItemId()) {
                    case 1 -> prompt("重命名笔记", "新名称", selected.title(), false,
                            name -> changeTitle(selected.id(), name));
                    case 2 -> {
                        ContentValues values = new ContentValues();
                        values.put("starred", selected.starred() ? 0 : 1);
                        notes.update(selected.id(), values);
                        showLibrary(false);
                    }
                    case 3 -> moveFolder(selected);
                    case 4 -> {
                        ContentValues values = new ContentValues();
                        values.put("trashed", 1);
                        notes.update(selected.id(), values);
                        openTabs.remove(selected.id());
                        showLibrary(false);
                    }
                }
                return true;
            });
        }
        menu.show();
    }

    private void moveFolder(Notes.Doc target) {
        List<String> folders = new ArrayList<>();
        folders.add("未分类");
        folders.addAll(notes.folders());
        new AlertDialog.Builder(this).setTitle("移动到文件夹").setItems(folders.toArray(new String[0]), (dialog, i) -> {
            ContentValues values = new ContentValues();
            values.put("folder", i == 0 ? "" : folders.get(i));
            notes.update(target.id(), values);
            showLibrary(false);
        }).show();
    }

    private void changeTitle(String id, String title) {
        if (title.trim().isEmpty()) return;
        ContentValues values = new ContentValues();
        values.put("title", title.trim());
        notes.update(id, values);
        if (editor == null) showLibrary(false);
        else {
            doc = notes.doc(id);
            refreshTabs();
        }
    }

    @Override public void importDocument() {
        pick(OPEN_PDF, "application/pdf");
    }

    private void pick(int code, String type) {
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        picker.addCategory(Intent.CATEGORY_OPENABLE);
        picker.setType(type);
        startActivityForResult(picker, code);
    }

    @Override public void openLibraryFolder() {
        new AlertDialog.Builder(this).setTitle("笔记库")
                .setItems(new String[]{"全部笔记", "废纸篓", "新建文件夹"}, (dialog, index) -> {
                    if (index == 2) createFolder();
                    else showLibrary(index == 1);
                }).show();
    }

    @Override public void openAppearance() {
        new AlertDialog.Builder(this).setTitle("配色与外观")
                .setMessage("采用墨页的薰衣草配色，浅色和深色跟随系统设置。纸张保持白色。")
                .setPositiveButton("完成", null).show();
    }

    @Override public void openHelp() {
        new AlertDialog.Builder(this).setTitle("使用说明")
                .setMessage("新建画布后可以直接用手指或触控笔写字。打开 PDF 后可在页面上批注。"
                        + "在编辑页右上角的更多菜单中，可以录音、导入音频和回听。笔迹和录音保存在本机。")
                .setPositiveButton("完成", null).show();
    }

    @Override public void openSettings() {
        new AlertDialog.Builder(this).setTitle("设置")
                .setMultiChoiceItems(new String[]{"只允许触控笔书写"}, new boolean[]{penOnly}, (dialog, index, enabled) -> {
                    penOnly = enabled;
                    getPreferences(MODE_PRIVATE).edit().putBoolean("penOnly", enabled).apply();
                    applyTool();
                }).setPositiveButton("完成", null).show();
    }

    private void showEditor(Notes.Doc target, int position) {
        if (recorder != null && (doc == null || !doc.id().equals(target.id()))) finishRecording(false);
        trash = false;
        doc = target;
        openTabs.add(target.id());
        ContentValues opened = new ContentValues();
        opened.put("opened", System.currentTimeMillis());
        notes.update(target.id(), opened);
        editor = new InkNoteEditorView(this, this);
        ink = new InkPaper(this, this);
        editor.setInkSurface(ink);
        editor.setDock(dock);
        editor.setCommandEnabled(InkNoteEditorView.Command.SPLIT, false);
        editor.setCommandEnabled(InkNoteEditorView.Command.ADD_PAGE, !target.isPdf());
        editor.setTool(tool, color, width);
        replace(editor);
        refreshTabs();
        showPage(position);
    }

    private void refreshTabs() {
        List<InkNoteEditorView.Tab> tabs = new ArrayList<>();
        for (String id : openTabs) {
            Notes.Doc opened = notes.doc(id);
            if (opened != null && !opened.trashed()) tabs.add(new InkNoteEditorView.Tab(id, opened.title()));
        }
        editor.setTabs(tabs, doc.id());
    }

    private void showPage(int index) {
        if (doc == null || index < 0 || index >= doc.pageCount()) return;
        Notes.Doc target = doc;
        int ticket = ++pageRequest;
        ink.setEnabled(false);
        page = null;
        runIo(() -> {
            Notes.Page loaded = notes.page(target.id(), index);
            Bitmap background = target.isPdf() ? NotebookFiles.renderPdf(notes.pdf(target), index) : null;
            return new LoadedPage(loaded, background, PageDrawing.decode(loaded.drawing()));
        }, loaded -> {
            if (ticket != pageRequest || editor == null) return;
            page = loaded.page();
            pdf = loaded.pdf();
            drawing = loaded.drawing();
            pagePosition = index;
            undo.clear();
            redo.clear();
            ink.show(pdf, page.paper(), dateLabel(), drawing);
            ink.setEnabled(true);
            ink.fit();
            applyTool();
            refreshPages();
            refreshMatrix();
            refreshHistory();
        }, failure -> {
            if (ticket == pageRequest) {
                report("页面无法打开", failure);
                showLibrary(false);
            }
        });
    }

    private record LoadedPage(Notes.Page page, Bitmap pdf, PageDrawing drawing) { }

    private String dateLabel() {
        return doc.kind() == LibraryModel.Kind.TIME ? NotebookFiles.dateLabel(page.created()) : "";
    }

    private void refreshPages() {
        List<Notes.Page> pages = notes.pages(doc.id());
        int first = Math.max(0, pagePosition - 14);
        int end = Math.min(pages.size(), pagePosition + 16);
        List<InkNoteEditorView.Thumbnail> window = new ArrayList<>();
        for (int i = first; i < end; i++) {
            Notes.Page item = pages.get(i);
            String title = item.bookmark() ? "★ " + item.title() : item.title();
            window.add(new InkNoteEditorView.Thumbnail(title, i == pagePosition ? pdf : null));
        }
        editor.setPageWindow(window, first, pagePosition, pages.size());
        editor.setCommandEnabled(InkNoteEditorView.Command.NEXT, pagePosition + 1 < pages.size());
        editor.setCommandEnabled(InkNoteEditorView.Command.PREVIOUS, pagePosition > 0);
    }

    private void refreshMatrix() {
        if (doc.kind() != LibraryModel.Kind.MATRIX) {
            editor.setMatrix(Collections.emptyList(), Collections.emptyList());
            return;
        }
        List<InkNoteEditorView.Variant> templates = new ArrayList<>();
        for (int i = 0; i < drawing.templates.size(); i++) {
            templates.add(new InkNoteEditorView.Variant(String.valueOf(i), drawing.templates.get(i).title,
                    drawing.selected == i, false));
        }
        List<InkNoteEditorView.Variant> layers = new ArrayList<>();
        PageDrawing.Template template = drawing.template();
        for (int i = 0; i < template.layers.size(); i++) {
            PageDrawing.Layer layer = template.layers.get(i);
            layers.add(new InkNoteEditorView.Variant(String.valueOf(i), layer.title, template.selected == i, layer.locked));
        }
        editor.setMatrix(templates, layers);
    }

    @Override public void command(InkNoteEditorView.Command command) {
        switch (command) {
            case LIBRARY -> showLibrary(false);
            case UNDO -> history(undo, redo);
            case REDO -> history(redo, undo);
            case ADD_DATE -> textMark(new PageDrawing.Point(.08f, .12f, 1), NotebookFiles.dateLabel(System.currentTimeMillis()), false);
            case SEARCH -> searchNote();
            case EXPORT -> export();
            case SPLIT -> { }
            case MORE -> more();
            case PREVIOUS -> showPage(pagePosition - 1);
            case NEXT -> showPage(pagePosition + 1);
            case PAGE_PICKER -> pagePicker();
            case ZOOM_IN -> ink.zoomBy(1.2f);
            case ZOOM_OUT -> ink.zoomBy(1f / 1.2f);
            case FIT_PAGE -> ink.fit();
            case ADD_PAGE -> {
                if (page != null && !doc.isPdf()) {
                    int next = notes.addPage(doc, page.paper());
                    doc = notes.doc(doc.id());
                    showPage(next);
                }
            }
            case ADD_TEMPLATE -> changeDrawing(() -> drawing.addTemplate());
            case FORK_TEMPLATE -> changeDrawing(() -> drawing.forkTemplate());
            case ADD_LAYER -> changeDrawing(() -> drawing.addLayer());
            case MERGE_LAYER -> changeDrawing(() -> drawing.mergeIntoLocked());
        }
    }

    @Override public void selectTool(InkNoteEditorView.Tool selected) {
        tool = selected;
        width = switch (selected) {
            case MARKER -> 16;
            case ERASER -> 18;
            case TEXT, COMMENT -> 20;
            default -> 2.3f;
        };
        editor.setTool(tool, color, width);
        applyTool();
    }

    @Override public void chooseColor(int selected) {
        color = selected;
        editor.setTool(tool, color, width);
        applyTool();
    }

    @Override public void chooseWidth(float size) {
        width = size;
        applyTool();
    }

    private void applyTool() {
        if (ink != null) ink.choose(tool, color, width, penOnly);
    }

    @Override public void changeDock(InkNoteEditorView.Dock placement) {
        dock = placement;
        getPreferences(MODE_PRIVATE).edit().putString("dock", placement.name()).apply();
    }

    @Override public void openTab(String id) {
        Notes.Doc next = notes.doc(id);
        if (next != null && !next.trashed() && !next.id().equals(doc.id())) showEditor(next, 0);
    }

    @Override public void openPage(int index) { showPage(index); }

    @Override public void selectTemplate(String id) {
        changeDrawing(() -> drawing.selected = Integer.parseInt(id));
    }

    @Override public void selectLayer(String id) {
        changeDrawing(() -> drawing.template().selected = Integer.parseInt(id));
    }

    @Override public void layerMenu(String id, View anchor) {
        if (page == null) return;
        int index = Integer.parseInt(id);
        PageDrawing.Layer layer = drawing.template().layers.get(index);
        PopupMenu menu = new PopupMenu(this, anchor);
        menu.getMenu().add(0, 1, 0, layer.locked ? "解锁" : "锁定");
        menu.getMenu().add(0, 2, 1, "重命名");
        menu.setOnMenuItemClickListener(item -> {
            if (item.getItemId() == 1) changeDrawing(() -> layer.locked = !layer.locked);
            else prompt("重命名图层", "图层名称", layer.title, false, name -> {
                if (!name.trim().isEmpty()) changeDrawing(() -> layer.title = name.trim());
            });
            return true;
        });
        menu.show();
    }

    @Override public void write(PageDrawing.Mark mark) {
        if (page == null || drawing.layer().locked) return;
        remember();
        ink.addMark(mark);
        saveDrawing();
    }

    @Override public void text(PageDrawing.Point point, boolean comment) {
        prompt(comment ? "添加批注" : "插入文字", "输入内容", "", true,
                value -> textMark(point, value, comment));
    }

    private void textMark(PageDrawing.Point point, String value, boolean comment) {
        if (value.trim().isEmpty()) return;
        float fontSize = tool == InkNoteEditorView.Tool.TEXT || tool == InkNoteEditorView.Tool.COMMENT ? width : 20;
        write(new PageDrawing.Mark(comment ? PageDrawing.Mode.COMMENT : PageDrawing.Mode.TEXT,
                comment ? 0xFF655789 : color, fontSize, Collections.singletonList(point), value));
    }

    @Override public void select(RectF square) {
        if (page == null || drawing.layer().locked) return;
        List<PageDrawing.Mark> selected = new ArrayList<>();
        for (PageDrawing.Mark mark : drawing.layer().marks) {
            if (mark.mode() == PageDrawing.Mode.ERASER) continue;
            for (PageDrawing.Point point : mark.points()) {
                if (square.contains(point.x(), point.y())) { selected.add(mark); break; }
            }
        }
        if (selected.isEmpty()) { toast("没有选中笔迹"); return; }
        new AlertDialog.Builder(this).setTitle("选中 " + selected.size() + " 项")
                .setItems(new String[]{"复制到选区右下方", "删除"}, (dialog, action) -> changeDrawing(() -> {
                    if (action == 1) drawing.layer().marks.removeAll(selected);
                    else for (PageDrawing.Mark mark : selected) {
                        List<PageDrawing.Point> shifted = new ArrayList<>();
                        for (PageDrawing.Point point : mark.points()) shifted.add(new PageDrawing.Point(
                                Math.min(.99f, point.x() + .035f), Math.min(.99f, point.y() + .035f), point.pressure()));
                        drawing.layer().marks.add(new PageDrawing.Mark(mark.mode(), mark.color(), mark.width(), shifted, mark.text()));
                    }
                })).setNegativeButton("取消", null).show();
    }

    @Override public void zoomChanged(int percent) {
        if (editor != null) editor.setZoomPercent(percent);
    }

    private void remember() {
        undo.addLast(drawing.copy());
        if (undo.size() > 40) undo.removeFirst();
        redo.clear();
    }

    private void changeDrawing(Runnable change) {
        if (page == null) return;
        remember();
        change.run();
        ink.setDrawing(drawing);
        refreshMatrix();
        saveDrawing();
    }

    private void history(ArrayDeque<PageDrawing> from, ArrayDeque<PageDrawing> to) {
        if (page == null || from.isEmpty()) return;
        to.addLast(drawing.copy());
        drawing = from.removeLast();
        ink.setDrawing(drawing);
        refreshMatrix();
        saveDrawing();
    }

    private void saveDrawing() {
        String id = doc.id();
        int position = pagePosition;
        PageDrawing snapshot = drawing.copy();
        refreshHistory();
        runIo(() -> { notes.saveDrawing(id, position, snapshot); return null; }, ignored -> { },
                error -> report("笔迹保存失败", error));
    }

    private void refreshHistory() {
        editor.setCommandEnabled(InkNoteEditorView.Command.UNDO, !undo.isEmpty());
        editor.setCommandEnabled(InkNoteEditorView.Command.REDO, !redo.isEmpty());
    }

    private void pagePicker() {
        if (doc == null) return;
        List<Notes.Page> pages = notes.pages(doc.id());
        String[] names = pages.stream().map(p -> (p.bookmark() ? "★ " : "") + p.title()).toArray(String[]::new);
        new AlertDialog.Builder(this).setTitle("跳转页面").setItems(names, (dialog, i) -> showPage(i)).show();
    }

    private void searchNote() {
        if (doc == null) return;
        Notes.Doc target = doc;
        prompt("搜索笔记内容", "输入文字", "", false, input -> {
            String query = input.trim().toLowerCase(Locale.ROOT);
            if (query.isEmpty()) return;
            runIo(() -> {
                List<Notes.Page> matches = new ArrayList<>();
                for (int i = 0; i < target.pageCount(); i++) {
                    Notes.Page candidate = notes.page(target.id(), i);
                    String content = candidate.title() + '\n' + PageDrawing.decode(candidate.drawing()).searchableText();
                    if (content.toLowerCase(Locale.ROOT).contains(query)) matches.add(candidate);
                }
                return matches;
            }, matches -> {
                if (doc == null || !target.id().equals(doc.id())) return;
                if (matches.isEmpty()) { toast("没有找到匹配的笔记文字"); return; }
                String[] names = matches.stream().map(Notes.Page::title).toArray(String[]::new);
                new AlertDialog.Builder(this).setTitle("搜索结果").setItems(names,
                        (dialog, i) -> showPage(matches.get(i).position())).show();
            }, error -> report("搜索失败", error));
        });
    }

    private void more() {
        if (page == null) return;
        String[] names = {"录音与回听", "编辑页面标题", page.bookmark() ? "移除书签" : "添加书签",
                "纸张样式", "导出图片版 PDF", "只用触控笔书写"};
        new AlertDialog.Builder(this).setTitle(doc.title()).setItems(names, (dialog, index) -> {
            switch (index) {
                case 0 -> audio();
                case 1 -> prompt("页面标题", "标题", page.title(), false, title -> updatePage("title", title.trim()));
                case 2 -> updatePage("bookmark", page.bookmark() ? "0" : "1");
                case 3 -> {
                    if (doc.isPdf()) { toast("纸张样式适用于空白笔记"); return; }
                    new AlertDialog.Builder(this).setTitle("纸张样式").setItems(PAPER_LABELS,
                            (d, choice) -> updatePage("paper", PAPERS[choice])).show();
                }
                case 4 -> export();
                case 5 -> openSettings();
            }
        }).show();
    }

    private void updatePage(String field, String value) {
        if (page == null || value.isEmpty()) return;
        String id = doc.id();
        int position = pagePosition;
        ContentValues values = new ContentValues();
        values.put(field, value);
        runIo(() -> { notes.updatePage(id, position, values); return null; }, ignored -> {
            if (doc != null && id.equals(doc.id()) && position == pagePosition) showPage(position);
        }, error -> report("更新页面失败", error));
    }

    private void export() {
        if (doc == null) return;
        mediaTarget = doc.id();
        Intent export = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        export.addCategory(Intent.CATEGORY_OPENABLE);
        export.setType("application/pdf");
        export.putExtra(Intent.EXTRA_TITLE, doc.title().replace('/', '_') + ".pdf");
        startActivityForResult(export, SAVE_PDF);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        Uri uri = data.getData();
        if (request == OPEN_PDF) importPdf(uri);
        else if (request == OPEN_AUDIO && mediaTarget != null) importAudio(uri, mediaTarget);
        else if (request == SAVE_PDF && mediaTarget != null) {
            Notes.Doc target = notes.doc(mediaTarget);
            if (target == null) return;
            toast("正在导出 PDF");
            runIo(() -> { NotebookFiles.exportPdf(this, notes, target, uri); return null; },
                    ignored -> toast("PDF 已导出"), error -> report("导出失败", error));
        }
    }

    private void importPdf(Uri uri) {
        toast("正在打开 PDF");
        runIo(() -> {
            File file = notes.newPdf();
            try {
                NotebookFiles.copyIn(getContentResolver(), uri, file);
                int count = NotebookFiles.countPdf(file);
                String title = NotebookFiles.displayName(getContentResolver(), uri, "PDF 文档");
                return notes.create(title.replaceFirst("(?i)\\.pdf$", ""), LibraryModel.Kind.READER, "", "blank", file.getName(), count);
            } catch (Exception error) {
                file.delete();
                throw error;
            }
        }, id -> showEditor(notes.doc(id), 0), error -> report("无法导入 PDF", error));
    }

    private void audio() {
        if (doc == null) return;
        String[] options = {recorder == null ? "开始录音" : "结束并保存录音", "回听本笔记的录音或音频", "导入音频"};
        new AlertDialog.Builder(this).setTitle("录音与回听").setItems(options, (dialog, i) -> {
            if (i == 0) {
                if (recorder != null) finishRecording(true);
                else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) startRecording();
                else requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, RECORD_PERMISSION);
            } else if (i == 1) audioList(doc);
            else {
                mediaTarget = doc.id();
                pick(OPEN_AUDIO, "audio/*");
            }
        }).show();
    }

    @Override public void onRequestPermissionsResult(int request, String[] names, int[] results) {
        super.onRequestPermissionsResult(request, names, results);
        if (request == RECORD_PERMISSION && results.length > 0) {
            if (results[0] == PackageManager.PERMISSION_GRANTED) startRecording();
            else toast("录音需要麦克风权限");
        }
    }

    private void startRecording() {
        if (doc == null || recorder != null) return;
        if (playingDialog != null) playingDialog.dismiss();
        try {
            String time = new SimpleDateFormat("yyyy-MM-dd HH-mm-ss", Locale.SIMPLIFIED_CHINESE).format(new Date());
            recording = new File(notes.audio(doc), "录音 " + time + " " + UUID.randomUUID().toString().substring(0, 6) + ".m4a");
            recorder = NotebookFiles.record(this, recording);
            toast("正在录音，可在更多菜单中结束并保存");
        } catch (IOException | RuntimeException error) {
            recording = null;
            report("无法录音", error);
        }
    }

    private void finishRecording(boolean announce) {
        MediaRecorder active = recorder;
        File output = recording;
        recorder = null;
        recording = null;
        try {
            active.stop();
            if (announce) toast("录音已保存");
        } catch (RuntimeException error) {
            if (output != null) output.delete();
            if (announce) toast("录音太短或未收到音频，请重新录制");
        } finally {
            active.release();
        }
    }

    private void importAudio(Uri uri, String id) {
        Notes.Doc target = notes.doc(id);
        if (target == null) return;
        runIo(() -> {
            String label = NotebookFiles.displayName(getContentResolver(), uri, "导入音频");
            label = label.replace('/', '_').replace('\\', '_').replaceAll("\\p{Cntrl}", "_");
            if (label.length() > 52) label = label.substring(0, 52);
            String suffix = UUID.randomUUID().toString().substring(0, 6);
            File output = new File(notes.audio(target), "音频 " + suffix + " " + label);
            NotebookFiles.copyIn(getContentResolver(), uri, output);
            return output;
        }, file -> {
            toast("音频已导入");
            if (doc != null && doc.id().equals(id)) play(file);
        }, error -> report("导入音频失败", error));
    }

    private void audioList(Notes.Doc target) {
        File[] clips = notes.audio(target).listFiles(file -> file.isFile() && !file.equals(recording));
        if (clips == null || clips.length == 0) { toast("这份笔记还没有可回听的音频"); return; }
        Arrays.sort(clips, Comparator.comparingLong(File::lastModified).reversed());
        String[] names = Arrays.stream(clips).map(File::getName).toArray(String[]::new);
        new AlertDialog.Builder(this).setTitle("回听音频").setItems(names, (dialog, i) -> play(clips[i]))
                .setNegativeButton("关闭", null).show();
    }

    private void play(File file) {
        if (playingDialog != null) playingDialog.dismiss();
        MediaPlayer player = new MediaPlayer();
        try {
            player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            player.setDataSource(file.getAbsolutePath());
        } catch (IOException | RuntimeException error) {
            player.release();
            report("无法播放音频", error);
            return;
        }
        LinearLayout body = column();
        TextView progress = new TextView(this);
        progress.setText("正在打开音频");
        body.addView(progress);
        SeekBar seek = new SeekBar(this);
        seek.setEnabled(false);
        seek.setContentDescription("回听进度");
        body.addView(seek);
        Button toggle = new Button(this);
        toggle.setText("播放");
        toggle.setEnabled(false);
        body.addView(toggle);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(file.getName()).setView(body)
                .setNegativeButton("关闭", null).create();
        playingDialog = dialog;
        Handler handler = new Handler(Looper.getMainLooper());
        Runnable timer = new Runnable() {
            @Override public void run() {
                int position = player.getCurrentPosition();
                seek.setProgress(position);
                progress.setText(clock(position) + " / " + clock(player.getDuration()));
                if (player.isPlaying()) handler.postDelayed(this, 250);
            }
        };
        dialog.setOnDismissListener(ignored -> {
            handler.removeCallbacksAndMessages(null);
            player.release();
            if (playingDialog == dialog) playingDialog = null;
        });
        player.setOnPreparedListener(ready -> {
            seek.setMax(Math.max(0, player.getDuration()));
            seek.setEnabled(true);
            toggle.setEnabled(true);
            toggle.setText("暂停");
            player.start();
            handler.post(timer);
        });
        player.setOnCompletionListener(ready -> { toggle.setText("播放"); handler.post(timer); });
        player.setOnErrorListener((ignored, kind, code) -> {
            dialog.dismiss();
            toast("此音频无法播放");
            return true;
        });
        toggle.setOnClickListener(ignored -> {
            handler.removeCallbacks(timer);
            if (player.isPlaying()) { player.pause(); toggle.setText("播放"); }
            else { player.start(); toggle.setText("暂停"); handler.post(timer); }
        });
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int value, boolean byUser) {
                if (byUser) player.seekTo(value);
            }
            @Override public void onStartTrackingTouch(SeekBar bar) { handler.removeCallbacks(timer); }
            @Override public void onStopTrackingTouch(SeekBar bar) { handler.post(timer); }
        });
        dialog.show();
        try {
            player.prepareAsync();
        } catch (RuntimeException error) {
            dialog.dismiss();
            report("无法播放音频", error);
        }
    }

    private static String clock(int time) {
        int seconds = Math.max(0, time / 1000);
        return String.format(Locale.ROOT, "%02d:%02d", seconds / 60, seconds % 60);
    }

    private LinearLayout column() {
        LinearLayout view = new LinearLayout(this);
        view.setOrientation(LinearLayout.VERTICAL);
        int padding = (int) (24 * getResources().getDisplayMetrics().density);
        view.setPadding(padding, padding / 3, padding, padding / 3);
        return view;
    }

    private void prompt(String title, String hint, String initial, boolean multiline, Consumer<String> save) {
        EditText input = new EditText(this);
        input.setHint(hint);
        input.setSingleLine(!multiline);
        if (multiline) input.setMinLines(3);
        input.setText(initial);
        input.selectAll();
        LinearLayout body = column();
        body.addView(input);
        new AlertDialog.Builder(this).setTitle(title).setView(body).setNegativeButton("取消", null)
                .setPositiveButton("确定", (dialog, which) -> save.accept(input.getText().toString())).show();
    }

    private <T> void runIo(Callable<T> task, Consumer<T> complete, Consumer<Exception> fail) {
        storageExecutor.execute(() -> {
            try {
                T result = task.call();
                runOnUiThread(() -> { if (!isDestroyed()) complete.accept(result); });
            } catch (Exception error) {
                runOnUiThread(() -> { if (!isDestroyed()) fail.accept(error); });
            }
        });
    }

    private void report(String label, Exception error) {
        android.util.Log.w("InkNote", label, error);
        toast(label);
    }

    private void toast(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }
}
