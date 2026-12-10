package io.inknote.tablet;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.Manifest;
import android.app.Instrumentation;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.pdf.PdfDocument;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import io.inknote.nativeui.InkNoteEditorView;
import io.inknote.nativeui.InkNoteLibraryView;
import io.inknote.nativeui.LibraryModel;

import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.File;
import java.io.FileOutputStream;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;

@RunWith(AndroidJUnit4.class)
public final class InkNoteSmokeTest {
    private final Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
    private final Context context = instrumentation.getTargetContext();

    @Test public void createsSavesAndReopensHandwriting() throws Exception {
        try (ActivityScenario<InkNoteActivity> scenario = ActivityScenario.launch(InkNoteActivity.class);
             Notes notes = new Notes(context)) {
            String id = newNote(scenario, notes);
            scenario.onActivity(activity -> {
                InkPaper paper = find(activity.getWindow().getDecorView(), InkPaper.class);
                float x = paper.getWidth() / 2f;
                float y = paper.getHeight() / 2f;
                long down = SystemClock.uptimeMillis();
                touch(paper, down, down, MotionEvent.ACTION_DOWN, x - 20, y);
                touch(paper, down, down + 12, MotionEvent.ACTION_MOVE, x, y - 10);
                touch(paper, down, down + 24, MotionEvent.ACTION_UP, x + 20, y);
            });
            waitFor(() -> !notes.page(id, 0).drawing().isEmpty(), "stroke saved to database");
            scenario.recreate();
            waitForPaper(scenario);
            try (Notes reopened = new Notes(context)) {
                PageDrawing drawing = PageDrawing.decode(reopened.page(id, 0).drawing());
                assertEquals(1, drawing.layer().marks.size());
                assertEquals(PageDrawing.Mode.PEN, drawing.layer().marks.get(0).mode());
                assertEquals(3, drawing.layer().marks.get(0).points().size());
            }
        }
    }

    @Test public void rendersAndExportsPdfWithAnnotation() throws Exception {
        File incoming = File.createTempFile("input-", ".pdf", context.getCacheDir());
        File exported = File.createTempFile("annotated-", ".pdf", context.getCacheDir());
        try (Notes notes = new Notes(context)) {
            PdfDocument pdf = new PdfDocument();
            try (FileOutputStream stream = new FileOutputStream(incoming)) {
                PdfDocument.Page page = pdf.startPage(new PdfDocument.PageInfo.Builder(300, 400, 1).create());
                Paint paint = new Paint();
                paint.setTextSize(24);
                page.getCanvas().drawText("InkNote PDF fixture", 15, 40, paint);
                pdf.finishPage(page);
                pdf.writeTo(stream);
            } finally {
                pdf.close();
            }
            File local = notes.newPdf();
            NotebookFiles.copyIn(context.getContentResolver(), Uri.fromFile(incoming), local);
            assertEquals(1, NotebookFiles.countPdf(local));
            int baseColor = centerColor(NotebookFiles.renderPdf(local, 0));
            assertTrue(Color.green(baseColor) > 220);
            String id = notes.create("PDF test", LibraryModel.Kind.READER, "", "blank", local.getName(), 1);
            PageDrawing drawing = new PageDrawing();
            drawing.layer().marks.add(new PageDrawing.Mark(PageDrawing.Mode.PEN, Color.RED, 40,
                    List.of(new PageDrawing.Point(.35f, .5f, 1), new PageDrawing.Point(.65f, .5f, 1)), ""));
            notes.saveDrawing(id, 0, drawing);
            NotebookFiles.exportPdf(context, notes, notes.doc(id), Uri.fromFile(exported));
            assertEquals(1, NotebookFiles.countPdf(exported));
            int color = centerColor(NotebookFiles.renderPdf(exported, 0));
            assertTrue(Color.red(color) > 220 && Color.green(color) < 50 && Color.blue(color) < 50);
        } finally {
            incoming.delete();
            exported.delete();
        }
    }

    @Test public void recordsAndPlaysAudioThroughTheNote() throws Exception {
        instrumentation.getUiAutomation().grantRuntimePermission(context.getPackageName(), Manifest.permission.RECORD_AUDIO);
        try (ActivityScenario<InkNoteActivity> scenario = ActivityScenario.launch(InkNoteActivity.class);
             Notes notes = new Notes(context)) {
            String id = newNote(scenario, notes);
            audioMenu(scenario);
            click("开始录音");
            File folder = notes.audio(notes.doc(id));
            waitFor(() -> {
                File[] files = folder.listFiles();
                return files != null && files.length == 1;
            }, "recorder creates an audio file");
            SystemClock.sleep(2500);
            audioMenu(scenario);
            click("结束并保存录音");
            instrumentation.waitForIdleSync();
            File[] clips = folder.listFiles();
            assertNotNull(clips);
            assertEquals(1, clips.length);
            try (MediaMetadataRetriever metadata = new MediaMetadataRetriever()) {
                metadata.setDataSource(clips[0].getAbsolutePath());
                String duration = metadata.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                assertNotNull(duration);
                assertTrue(Long.parseLong(duration) >= 1000);
            }
            audioMenu(scenario);
            click("回听本笔记的录音或音频");
            click(clips[0].getName());
            waitFor(() -> visible("暂停") != null, "recording plays");
            waitFor(() -> visible("播放") != null, "playing the recording reaches completion");
        }
    }

    private static int centerColor(Bitmap bitmap) {
        try {
            return bitmap.getPixel(bitmap.getWidth() / 2, bitmap.getHeight() / 2);
        } finally {
            bitmap.recycle();
        }
    }

    private String newNote(ActivityScenario<InkNoteActivity> scenario, Notes notes) {
        List<LibraryModel.Entry> before = notes.list(false);
        scenario.onActivity(activity -> {
            assertNotNull(find(activity.getWindow().getDecorView(), InkNoteLibraryView.class));
            activity.create(LibraryModel.Kind.PLAIN, "");
        });
        click("创建");
        waitForPaper(scenario);
        for (LibraryModel.Entry entry : notes.list(false)) {
            if (before.stream().noneMatch(old -> old.id.equals(entry.id))) return entry.id;
        }
        throw new AssertionError("New note was not saved");
    }

    private void waitForPaper(ActivityScenario<InkNoteActivity> scenario) {
        waitFor(() -> {
            AtomicReference<InkPaper> ready = new AtomicReference<>();
            scenario.onActivity(activity -> {
                InkPaper paper = find(activity.getWindow().getDecorView(), InkPaper.class);
                if (paper != null && paper.isEnabled() && paper.getWidth() > 0) ready.set(paper);
            });
            return ready.get() != null;
        }, "drawing surface ready");
    }

    private void audioMenu(ActivityScenario<InkNoteActivity> scenario) {
        scenario.onActivity(activity -> activity.command(InkNoteEditorView.Command.MORE));
        click("录音与回听");
    }

    private void click(String text) {
        waitFor(() -> {
            AccessibilityNodeInfo item = visible(text);
            while (item != null) {
                if (item.isClickable() && item.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true;
                item = item.getParent();
            }
            return false;
        }, "click " + text);
        instrumentation.waitForIdleSync();
    }

    private AccessibilityNodeInfo visible(String text) {
        AccessibilityNodeInfo root = instrumentation.getUiAutomation().getRootInActiveWindow();
        if (root == null) return null;
        for (AccessibilityNodeInfo item : root.findAccessibilityNodeInfosByText(text)) {
            if (text.contentEquals(item.getText() == null ? "" : item.getText()) && item.isVisibleToUser()) return item;
        }
        return null;
    }

    private static <T extends View> T find(View view, Class<T> type) {
        if (type.isInstance(view)) return type.cast(view);
        if (view instanceof ViewGroup group) {
            for (int i = 0; i < group.getChildCount(); i++) {
                T match = find(group.getChildAt(i), type);
                if (match != null) return match;
            }
        }
        return null;
    }

    private static void touch(InkPaper view, long down, long time, int action, float x, float y) {
        MotionEvent event = MotionEvent.obtain(down, time, action, x, y, 0);
        try {
            assertTrue(view.dispatchTouchEvent(event));
        } finally {
            event.recycle();
        }
    }

    private static void waitFor(BooleanSupplier condition, String description) {
        long deadline = SystemClock.uptimeMillis() + 10_000;
        do {
            if (condition.getAsBoolean()) return;
            SystemClock.sleep(50);
        } while (SystemClock.uptimeMillis() < deadline);
        throw new AssertionError("Timed out waiting for " + description);
    }
}
