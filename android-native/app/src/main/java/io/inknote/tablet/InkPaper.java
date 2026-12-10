package io.inknote.tablet;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.DashPathEffect;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.RectF;
import android.os.Build;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.View;

import io.inknote.nativeui.InkNoteEditorView.Tool;

import java.util.ArrayList;
import java.util.List;

final class InkPaper extends View {
    interface Actions {
        void write(PageDrawing.Mark mark);
        void text(PageDrawing.Point point, boolean comment);
        void select(RectF area);
        void zoomChanged(int percent);
    }

    private static final PorterDuffXfermode CLEAR = new PorterDuffXfermode(PorterDuff.Mode.CLEAR);
    private final Actions actions;
    private final RectF paperRect = new RectF();
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Paint strokePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final List<PageDrawing.Point> current = new ArrayList<>();
    private final ScaleGestureDetector scaleDetector;
    private Bitmap sheet;
    private Bitmap fixed;
    private Bitmap editable;
    private Bitmap live;
    private Bitmap scratch;
    private Canvas liveCanvas;
    private PageDrawing drawing = new PageDrawing();
    private Tool tool = Tool.PEN;
    private int color = 0xFF1F1F1F;
    private float width = 2.3f;
    private float zoom = 1f;
    private float offsetX;
    private float offsetY;
    private float panX;
    private float panY;
    private int pointer = -1;
    private boolean pinching;
    private boolean penOnly;
    private boolean placingText;

    InkPaper(Context context, Actions actions) {
        super(context);
        this.actions = actions;
        setContentDescription("笔迹画布");
        setFocusable(true);
        scaleDetector = new ScaleGestureDetector(context, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            @Override public boolean onScale(ScaleGestureDetector detector) {
                float newZoom = zoom * detector.getScaleFactor();
                zoomTo(newZoom, detector.getFocusX(), detector.getFocusY());
                return true;
            }
        });
    }

    void show(Bitmap pdf, String paper, String date, PageDrawing drawing) {
        this.drawing = drawing;
        int w = pdf == null ? 900 : pdf.getWidth();
        int h = pdf == null ? 1273 : pdf.getHeight();
        ensureBuffers(w, h);
        drawSheet(new Canvas(sheet), new RectF(0, 0, w, h), pdf, paper, date, paint);
        updateRect();
        rebuild();
    }

    private void ensureBuffers(int w, int h) {
        if (fixed != null && fixed.getWidth() == w && fixed.getHeight() == h) return;
        sheet = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        fixed = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        editable = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        live = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        scratch = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        liveCanvas = new Canvas(live);
    }

    void setDrawing(PageDrawing drawing) {
        this.drawing = drawing;
        rebuild();
    }

    void addMark(PageDrawing.Mark mark) {
        if (drawing.layer().locked) return;
        drawing.layer().marks.add(mark);
        drawMark(new Canvas(editable), mark, editable.getWidth(), editable.getHeight(), strokePaint);
        invalidate();
    }

    private void rebuild() {
        clearGesture();
        if (fixed == null) return;
        fixed.eraseColor(Color.TRANSPARENT);
        editable.eraseColor(Color.TRANSPARENT);
        Canvas canvas = new Canvas(fixed);
        for (PageDrawing.Layer layer : drawing.template().layers) {
            if (!layer.locked) continue;
            drawLayer(layer, scratch, strokePaint);
            canvas.drawBitmap(scratch, 0, 0, null);
        }
        PageDrawing.Layer selected = drawing.layer();
        if (!selected.locked) drawLayer(selected, editable, strokePaint);
        invalidate();
    }

    void choose(Tool tool, int color, float width, boolean onlyPen) {
        this.tool = tool;
        this.color = color;
        this.width = width;
        penOnly = onlyPen;
    }

    void zoomBy(float factor) {
        zoomTo(zoom * factor, getWidth() / 2f, getHeight() / 2f);
    }

    void fit() {
        offsetX = 0;
        offsetY = 0;
        zoom = 1f;
        updateRect();
        actions.zoomChanged(100);
        invalidate();
    }

    int zoomPercent() { return Math.round(zoom * 100); }

    private void zoomTo(float next, float focusX, float focusY) {
        float newZoom = Math.max(.65f, Math.min(5f, next));
        float multiplier = newZoom / zoom;
        offsetX = focusX - getWidth() / 2f - (focusX - getWidth() / 2f - offsetX) * multiplier;
        offsetY = focusY - getHeight() / 2f - (focusY - getHeight() / 2f - offsetY) * multiplier;
        zoom = newZoom;
        updateRect();
        actions.zoomChanged(zoomPercent());
        invalidate();
    }

    @Override protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        updateRect();
    }

    private void updateRect() {
        int width = sheet == null ? 900 : sheet.getWidth();
        int height = sheet == null ? 1273 : sheet.getHeight();
        float density = getResources().getDisplayMetrics().density;
        float usableWidth = Math.max(1, getWidth() - 40 * density);
        float usableHeight = Math.max(1, getHeight() - 78 * density);
        float scale = Math.min(usableWidth / width, usableHeight / height) * zoom;
        float pageWidth = width * scale;
        float pageHeight = height * scale;
        float limitX = Math.max(pageWidth, getWidth()) / 2f;
        float limitY = Math.max(pageHeight, getHeight()) / 2f;
        offsetX = Math.max(-limitX, Math.min(limitX, offsetX));
        offsetY = Math.max(-limitY, Math.min(limitY, offsetY));
        float left = (getWidth() - pageWidth) / 2f + offsetX;
        float top = (getHeight() - pageHeight) / 2f + offsetY;
        paperRect.set(left, top, left + pageWidth, top + pageHeight);
    }

    @Override protected void onDraw(Canvas canvas) {
        if (fixed == null) return;
        canvas.drawBitmap(sheet, null, paperRect, paint);
        canvas.drawBitmap(fixed, null, paperRect, paint);
        Bitmap working = pointer != -1 && tool == Tool.ERASER && !current.isEmpty() ? live : editable;
        canvas.drawBitmap(working, null, paperRect, paint);
        if (!current.isEmpty() && (tool == Tool.PEN || tool == Tool.MARKER)) {
            paint.setAlpha(tool == Tool.MARKER ? 95 : 255);
            canvas.drawBitmap(live, null, paperRect, paint);
            paint.setAlpha(255);
        }
        if (current.size() > 1 && (tool == Tool.RECT || tool == Tool.LASSO)) {
            PageDrawing.Point first = current.get(0);
            PageDrawing.Point last = current.get(current.size() - 1);
            Paint preview = strokePaint;
            preview.setStyle(Paint.Style.STROKE);
            preview.setColor(tool == Tool.LASSO ? 0xFF1A73E8 : color);
            preview.setStrokeWidth(Math.max(1, width * paperRect.width() / 1000f));
            preview.setPathEffect(tool == Tool.LASSO ? new DashPathEffect(new float[]{12, 7}, 0) : null);
            canvas.save();
            canvas.clipRect(paperRect);
            canvas.drawRect(paperRect.left + Math.min(first.x(), last.x()) * paperRect.width(),
                    paperRect.top + Math.min(first.y(), last.y()) * paperRect.height(),
                    paperRect.left + Math.max(first.x(), last.x()) * paperRect.width(),
                    paperRect.top + Math.max(first.y(), last.y()) * paperRect.height(), preview);
            canvas.restore();
            preview.setPathEffect(null);
            preview.setStyle(Paint.Style.FILL);
        }
    }

    @Override public boolean onTouchEvent(MotionEvent event) {
        if (!isEnabled()) return false;
        scaleDetector.onTouchEvent(event);
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                pinching = false;
                pointer = event.getPointerId(0);
                panX = event.getX();
                panY = event.getY();
                placingText = false;
                if (tool == Tool.HAND) return true;
                if (fixed == null || !paperRect.contains(panX, panY)
                        || penOnly && event.getToolType(0) != MotionEvent.TOOL_TYPE_STYLUS) {
                    pointer = -1;
                    return true;
                }
                if (drawing.layer().locked) {
                    pointer = -1;
                    return true;
                }
                if (tool == Tool.TEXT || tool == Tool.COMMENT) {
                    placingText = true;
                    return true;
                }
                if (event.getToolType(0) == MotionEvent.TOOL_TYPE_STYLUS) requestUnbufferedDispatch(event);
                live.eraseColor(Color.TRANSPARENT);
                if (tool == Tool.ERASER) liveCanvas.drawBitmap(editable, 0, 0, null);
                append(event.getX(), event.getY(), event.getPressure());
                return true;
            case MotionEvent.ACTION_POINTER_DOWN:
                pinching = true;
                clearGesture();
                invalidate();
                return true;
            case MotionEvent.ACTION_MOVE:
                if (pinching || pointer == -1 || placingText) return true;
                int index = event.findPointerIndex(pointer);
                if (index < 0) return true;
                if (tool == Tool.HAND) {
                    offsetX += event.getX(index) - panX;
                    offsetY += event.getY(index) - panY;
                    panX = event.getX(index);
                    panY = event.getY(index);
                    updateRect();
                    invalidate();
                    return true;
                }
                for (int h = 0; h < event.getHistorySize(); h++) {
                    append(event.getHistoricalX(index, h), event.getHistoricalY(index, h),
                            event.getHistoricalPressure(index, h));
                }
                append(event.getX(index), event.getY(index), event.getPressure(index));
                return true;
            case MotionEvent.ACTION_UP:
                if (Build.VERSION.SDK_INT >= 33 && (event.getFlags() & MotionEvent.FLAG_CANCELED) != 0) {
                    clearGesture();
                    invalidate();
                    return true;
                }
                if (!pinching && pointer != -1) finish(event);
                clearGesture();
                invalidate();
                performClick();
                return true;
            case MotionEvent.ACTION_CANCEL:
                clearGesture();
                invalidate();
                return true;
            default: return true;
        }
    }

    @Override public boolean performClick() { return super.performClick(); }

    private void clearGesture() {
        pointer = -1;
        placingText = false;
        current.clear();
    }

    private PageDrawing.Point point(float x, float y, float pressure) {
        return new PageDrawing.Point(clamp((x - paperRect.left) / paperRect.width()),
                clamp((y - paperRect.top) / paperRect.height()), Math.max(.15f, clamp(pressure)));
    }

    private static float clamp(float value) { return Math.max(0, Math.min(1, value)); }

    private void append(float x, float y, float pressure) {
        PageDrawing.Point next = point(x, y, pressure);
        PageDrawing.Point previous = current.isEmpty() ? next : current.get(current.size() - 1);
        if (!current.isEmpty() && next.x() == previous.x() && next.y() == previous.y()) return;
        current.add(next);
        if (tool == Tool.PEN || tool == Tool.MARKER || tool == Tool.ERASER) {
            strokePaint.setColor(color);
            strokePaint.setAlpha(255);
            strokePaint.setStrokeCap(Paint.Cap.ROUND);
            strokePaint.setXfermode(tool == Tool.ERASER ? CLEAR : null);
            segment(liveCanvas, previous, next, live.getWidth(), live.getHeight(), width,
                    tool == Tool.PEN, strokePaint);
            strokePaint.setXfermode(null);
        }
        invalidate();
    }

    private void finish(MotionEvent event) {
        if (placingText) {
            actions.text(point(event.getX(), event.getY(), 1), tool == Tool.COMMENT);
            return;
        }
        if (current.isEmpty()) return;
        // The up event can report zero pressure even though the last real sample did not.
        append(event.getX(), event.getY(), current.get(current.size() - 1).pressure());
        if (tool == Tool.LASSO) {
            if (current.size() > 1) {
                PageDrawing.Point from = current.get(0);
                PageDrawing.Point to = current.get(current.size() - 1);
                actions.select(new RectF(Math.min(from.x(), to.x()), Math.min(from.y(), to.y()),
                        Math.max(from.x(), to.x()), Math.max(from.y(), to.y())));
            }
            return;
        }
        PageDrawing.Mode mode = switch (tool) {
            case MARKER -> PageDrawing.Mode.MARKER;
            case ERASER -> PageDrawing.Mode.ERASER;
            case RECT -> PageDrawing.Mode.RECT;
            default -> PageDrawing.Mode.PEN;
        };
        List<PageDrawing.Point> points = current;
        if (mode == PageDrawing.Mode.RECT && current.size() > 1) {
            points = new ArrayList<>(2);
            points.add(current.get(0));
            points.add(current.get(current.size() - 1));
        }
        actions.write(new PageDrawing.Mark(mode, color, width, points, ""));
    }

    static void drawSheet(Canvas canvas, RectF rect, Bitmap pdf, String paper, String date, Paint paint) {
        canvas.save();
        canvas.clipRect(rect);
        paint.setColor(Color.WHITE);
        paint.setStyle(Paint.Style.FILL);
        canvas.drawRect(rect, paint);
        if (pdf != null) {
            canvas.drawBitmap(pdf, null, rect, paint);
        } else if (!"blank".equals(paper)) {
            paint.setColor(0xFFD5D1DA);
            float step = rect.width() / 32f;
            paint.setStrokeWidth(Math.max(.55f, rect.width() / 1000f));
            if ("dot".equals(paper)) {
                for (float x = rect.left + step; x < rect.right; x += step) {
                    for (float y = rect.top + step; y < rect.bottom; y += step) {
                        canvas.drawCircle(x, y, Math.max(.5f, rect.width() / 850f), paint);
                    }
                }
            } else {
                for (float y = rect.top + step; y < rect.bottom; y += step) canvas.drawLine(rect.left, y, rect.right, y, paint);
                if ("grid".equals(paper)) {
                    for (float x = rect.left + step; x < rect.right; x += step) canvas.drawLine(x, rect.top, x, rect.bottom, paint);
                }
            }
        }
        if (!date.isEmpty() && pdf == null) {
            paint.setTextSize(rect.width() * .025f);
            paint.setColor(0xFF655789);
            canvas.drawText(date, rect.left + rect.width() * .06f, rect.top + rect.width() * .08f, paint);
        }
        canvas.restore();
    }

    static void drawLayer(PageDrawing.Layer layer, Bitmap buffer, Paint paint) {
        buffer.eraseColor(Color.TRANSPARENT);
        Canvas canvas = new Canvas(buffer);
        for (PageDrawing.Mark mark : layer.marks) drawMark(canvas, mark, buffer.getWidth(), buffer.getHeight(), paint);
    }

    private static void drawMark(Canvas canvas, PageDrawing.Mark mark, int w, int h, Paint paint) {
        if (mark.points().isEmpty()) return;
        paint.setColor(mark.color());
        paint.setAlpha(255);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
        PageDrawing.Point first = mark.points().get(0);
        int length = mark.points().size();
        float scaledWidth = Math.max(.5f, mark.width() * w / 1000f);
        switch (mark.mode()) {
            case TEXT, COMMENT:
                paint.setStyle(Paint.Style.FILL);
                paint.setTextSize(Math.max(12f * w / 1000f, scaledWidth));
                float y = first.y() * h;
                for (String line : mark.text().split("\n", -1)) {
                    canvas.drawText(line, first.x() * w, y, paint);
                    y += paint.getTextSize() * 1.25f;
                }
                break;
            case RECT:
                PageDrawing.Point end = mark.points().get(length - 1);
                paint.setStyle(Paint.Style.STROKE);
                paint.setStrokeWidth(scaledWidth);
                canvas.drawRect(Math.min(first.x(), end.x()) * w, Math.min(first.y(), end.y()) * h,
                        Math.max(first.x(), end.x()) * w, Math.max(first.y(), end.y()) * h, paint);
                break;
            case MARKER:
                paint.setStyle(Paint.Style.STROKE);
                paint.setStrokeWidth(scaledWidth);
                paint.setAlpha(95);
                Path path = new Path();
                path.moveTo(first.x() * w, first.y() * h);
                for (int i = 1; i < length; i++) path.lineTo(mark.points().get(i).x() * w, mark.points().get(i).y() * h);
                if (length == 1) path.lineTo(first.x() * w + .01f, first.y() * h);
                canvas.drawPath(path, paint);
                break;
            default:
                paint.setXfermode(mark.mode() == PageDrawing.Mode.ERASER ? CLEAR : null);
                segment(canvas, first, first, w, h, mark.width(), mark.mode() == PageDrawing.Mode.PEN, paint);
                for (int i = 1; i < length; i++) {
                    segment(canvas, mark.points().get(i - 1), mark.points().get(i), w, h,
                            mark.width(), mark.mode() == PageDrawing.Mode.PEN, paint);
                }
                paint.setXfermode(null);
                break;
        }
        paint.setAlpha(255);
        paint.setStyle(Paint.Style.FILL);
    }

    private static void segment(Canvas canvas, PageDrawing.Point from, PageDrawing.Point to,
                                int w, int h, float width, boolean usePressure, Paint paint) {
        float pressure = usePressure ? .35f + .65f * (from.pressure() + to.pressure()) / 2f : 1f;
        float size = Math.max(.5f, width / 1000f * w * pressure);
        paint.setStrokeWidth(size);
        if (from.equals(to)) {
            paint.setStyle(Paint.Style.FILL);
            canvas.drawCircle(to.x() * w, to.y() * h, size / 2f, paint);
        } else {
            paint.setStyle(Paint.Style.STROKE);
            canvas.drawLine(from.x() * w, from.y() * h, to.x() * w, to.y() * h, paint);
        }
    }
}
