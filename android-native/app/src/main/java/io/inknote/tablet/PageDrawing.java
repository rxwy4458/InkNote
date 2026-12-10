package io.inknote.tablet;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

final class PageDrawing {
    enum Mode { PEN, MARKER, ERASER, RECT, TEXT, COMMENT }

    record Point(float x, float y, float pressure) { }

    record Mark(Mode mode, int color, float width, List<Point> points, String text) {
        Mark {
            points = new ArrayList<>(points);
        }
    }

    static final class Layer {
        String title;
        boolean locked;
        final List<Mark> marks;

        Layer(String title, boolean locked, List<Mark> marks) {
            this.title = title;
            this.locked = locked;
            this.marks = new ArrayList<>(marks);
        }

        Layer copy() {
            return new Layer(title, locked, marks);
        }
    }

    static final class Template {
        String title;
        int selected;
        final List<Layer> layers;

        Template(String title, int selected, List<Layer> layers) {
            this.title = title;
            this.selected = selected;
            this.layers = layers;
        }

        Template copy() {
            List<Layer> copied = new ArrayList<>();
            for (Layer layer : layers) copied.add(layer.copy());
            return new Template(title, selected, copied);
        }
    }

    final List<Template> templates = new ArrayList<>();
    int selected;

    PageDrawing() {
        templates.add(emptyTemplate("模板 1"));
    }

    private static Template emptyTemplate(String title) {
        List<Layer> layers = new ArrayList<>();
        layers.add(new Layer("图层 1", false, new ArrayList<>()));
        return new Template(title, 0, layers);
    }

    Template template() {
        return templates.get(selected);
    }

    Layer layer() {
        return template().layers.get(template().selected);
    }

    PageDrawing copy() {
        PageDrawing copied = new PageDrawing();
        copied.templates.clear();
        for (Template template : templates) copied.templates.add(template.copy());
        copied.selected = selected;
        return copied;
    }

    void addTemplate() {
        templates.add(selected + 1, emptyTemplate("模板 " + (templates.size() + 1)));
        selected++;
    }

    void forkTemplate() {
        List<Layer> layers = new ArrayList<>();
        for (Layer layer : template().layers) if (layer.locked) layers.add(layer.copy());
        layers.add(new Layer("草稿", false, new ArrayList<>()));
        templates.add(selected + 1, new Template(template().title + " 分叉", layers.size() - 1, layers));
        selected++;
    }

    void addLayer() {
        Template template = template();
        template.layers.add(template.selected + 1, new Layer("图层 " + (template.layers.size() + 1),
                false, new ArrayList<>()));
        template.selected++;
    }

    void mergeIntoLocked() {
        Template template = template();
        Layer active = layer();
        if (active.locked) return;
        for (int i = template.selected - 1; i >= 0; i--) {
            Layer target = template.layers.get(i);
            if (target.locked) {
                target.marks.addAll(active.marks);
                template.layers.remove(template.selected);
                template.selected = i;
                return;
            }
        }
        active.locked = true;
    }

    String searchableText() {
        StringBuilder text = new StringBuilder();
        for (Template template : templates) {
            for (Layer layer : template.layers) {
                for (Mark mark : layer.marks) {
                    if (!mark.text().isEmpty()) text.append(mark.text()).append('\n');
                }
            }
        }
        return text.toString();
    }

    String encode() throws JSONException {
        JSONArray encodedTemplates = new JSONArray();
        for (Template template : templates) {
            JSONArray encodedLayers = new JSONArray();
            for (Layer layer : template.layers) {
                JSONArray marks = new JSONArray();
                for (Mark mark : layer.marks) {
                    JSONArray points = new JSONArray();
                    for (Point point : mark.points()) {
                        points.put(point.x()).put(point.y()).put(point.pressure());
                    }
                    marks.put(new JSONObject().put("mode", mark.mode().name()).put("color", mark.color())
                            .put("width", mark.width()).put("points", points).put("text", mark.text()));
                }
                encodedLayers.put(new JSONObject().put("title", layer.title).put("locked", layer.locked)
                        .put("marks", marks));
            }
            encodedTemplates.put(new JSONObject().put("title", template.title).put("selected", template.selected)
                    .put("layers", encodedLayers));
        }
        return new JSONObject().put("version", 1).put("selected", selected)
                .put("templates", encodedTemplates).toString();
    }

    static PageDrawing decode(String value) throws JSONException {
        PageDrawing drawing = new PageDrawing();
        if (value.isEmpty()) return drawing;
        JSONObject root = new JSONObject(value);
        JSONArray templates = root.getJSONArray("templates");
        if (root.getInt("version") != 1 || templates.length() == 0) throw new JSONException("笔迹数据无效");
        drawing.templates.clear();
        for (int i = 0; i < templates.length(); i++) {
            JSONObject template = templates.getJSONObject(i);
            JSONArray layers = template.getJSONArray("layers");
            List<Layer> decoded = new ArrayList<>();
            for (int j = 0; j < layers.length(); j++) {
                JSONObject layer = layers.getJSONObject(j);
                JSONArray marks = layer.getJSONArray("marks");
                List<Mark> allMarks = new ArrayList<>();
                for (int k = 0; k < marks.length(); k++) {
                    JSONObject mark = marks.getJSONObject(k);
                    JSONArray points = mark.getJSONArray("points");
                    if (points.length() == 0 || points.length() % 3 != 0) throw new JSONException("笔迹点无效");
                    List<Point> decodedPoints = new ArrayList<>();
                    for (int p = 0; p < points.length(); p += 3) {
                        decodedPoints.add(new Point((float) points.getDouble(p), (float) points.getDouble(p + 1),
                                (float) points.getDouble(p + 2)));
                    }
                    allMarks.add(new Mark(Mode.valueOf(mark.getString("mode")), mark.getInt("color"),
                            (float) mark.getDouble("width"), decodedPoints, mark.getString("text")));
                }
                decoded.add(new Layer(layer.getString("title"), layer.getBoolean("locked"), allMarks));
            }
            int selected = template.getInt("selected");
            if (selected < 0 || selected >= decoded.size()) throw new JSONException("图层编号无效");
            drawing.templates.add(new Template(template.getString("title"), selected, decoded));
        }
        drawing.selected = root.getInt("selected");
        if (drawing.selected < 0 || drawing.selected >= drawing.templates.size()) throw new JSONException("模板编号无效");
        return drawing;
    }
}
