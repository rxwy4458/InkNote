package io.inknote.tablet;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.pdf.PdfDocument;
import android.graphics.pdf.PdfRenderer;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import io.inknote.nativeui.LibraryModel;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

final class NotebookFiles {
    private NotebookFiles() { }

    static String displayName(ContentResolver resolver, Uri uri, String fallback) {
        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME},
                null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String name = cursor.getString(0);
                if (name != null && !name.trim().isEmpty()) return name;
            }
        } catch (RuntimeException ignored) {
            // A document provider may allow streams but decline metadata queries.
        }
        return fallback;
    }

    static void copyIn(ContentResolver resolver, Uri uri, File file) throws IOException {
        try (InputStream input = resolver.openInputStream(uri); OutputStream output = new FileOutputStream(file)) {
            if (input == null) throw new IOException("文件无法读取");
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
        } catch (IOException | RuntimeException error) {
            file.delete();
            throw error;
        }
    }

    static int countPdf(File file) throws IOException {
        try (PdfRenderer renderer = openPdf(file)) {
            return renderer.getPageCount();
        }
    }

    static Bitmap renderPdf(File file, int page) throws IOException {
        try (PdfRenderer renderer = openPdf(file)) {
            return renderPdf(renderer, page, 1536);
        }
    }

    private static PdfRenderer openPdf(File file) throws IOException {
        ParcelFileDescriptor descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
        try {
            return new PdfRenderer(descriptor);
        } catch (IOException | RuntimeException error) {
            descriptor.close();
            throw error;
        }
    }

    private static Bitmap renderPdf(PdfRenderer renderer, int position, int maxSide) {
        try (PdfRenderer.Page page = renderer.openPage(position)) {
            int width = page.getWidth();
            int height = page.getHeight();
            if (width <= 0 || height <= 0) throw new IllegalArgumentException("PDF 页面尺寸无效");
            float ratio = (float) maxSide / Math.max(width, height);
            Bitmap rendered = Bitmap.createBitmap(Math.max(1, Math.round(width * ratio)),
                    Math.max(1, Math.round(height * ratio)), Bitmap.Config.ARGB_8888);
            rendered.eraseColor(Color.WHITE);
            page.render(rendered, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            return rendered;
        }
    }

    static void exportPdf(Context context, Notes notes, Notes.Doc doc, Uri destination) throws Exception {
        File temporary = File.createTempFile("inknote-export-", ".pdf", context.getCacheDir());
        try {
            PdfDocument output = new PdfDocument();
            try (PdfRenderer source = doc.isPdf() ? openPdf(notes.pdf(doc)) : null;
                 OutputStream local = new FileOutputStream(temporary)) {
                for (int i = 0; i < doc.pageCount(); i++) {
                    exportPage(output, source, notes.page(doc.id(), i), doc, i);
                }
                output.writeTo(local);
            } finally {
                output.close();
            }
            try (OutputStream outside = context.getContentResolver().openOutputStream(destination, "wt")) {
                if (outside == null) throw new IOException("导出文件无法写入");
                java.nio.file.Files.copy(temporary.toPath(), outside);
            }
        } finally {
            temporary.delete();
        }
    }

    private static void exportPage(PdfDocument destination, PdfRenderer source, Notes.Page from,
                                   Notes.Doc doc, int position) throws Exception {
        Bitmap background = source == null ? null : renderPdf(source, position, 1800);
        PageDrawing drawing = PageDrawing.decode(from.drawing());
        int width = 595;
        int height = background == null ? 842 : Math.max(1, Math.min(2400,
                Math.round(595f * background.getHeight() / background.getWidth())));
        PdfDocument.Page output = destination.startPage(new PdfDocument.PageInfo.Builder(width, height, position + 1).create());
        Bitmap layerPixels = Bitmap.createBitmap(width * 2, height * 2, Bitmap.Config.ARGB_8888);
        try {
            Canvas canvas = output.getCanvas();
            RectF bounds = new RectF(0, 0, width, height);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
            String date = doc.kind() == LibraryModel.Kind.TIME ? dateLabel(from.created()) : "";
            InkPaper.drawSheet(canvas, bounds, background, from.paper(), date, paint);
            for (PageDrawing.Layer layer : drawing.template().layers) {
                if (layer.locked || layer == drawing.layer()) {
                    InkPaper.drawLayer(layer, layerPixels, paint);
                    canvas.drawBitmap(layerPixels, null, bounds, paint);
                }
            }
        } finally {
            destination.finishPage(output);
            if (background != null) background.recycle();
            layerPixels.recycle();
        }
    }

    static String dateLabel(long time) {
        return new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.SIMPLIFIED_CHINESE).format(new Date(time));
    }

    static MediaRecorder record(Context context, File file) throws IOException {
        MediaRecorder recorder = Build.VERSION.SDK_INT >= 31 ? new MediaRecorder(context) : new MediaRecorder();
        try {
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setAudioEncodingBitRate(64000);
            recorder.setOutputFile(file);
            recorder.prepare();
            recorder.start();
            return recorder;
        } catch (IOException | RuntimeException error) {
            recorder.release();
            file.delete();
            throw error;
        }
    }
}
