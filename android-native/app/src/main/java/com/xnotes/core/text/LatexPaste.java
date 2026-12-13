package com.xnotes.core.text;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/** Clipboard text and UTF-16 ranges in the delimiter-free text used by the flow editor. */
public final class LatexPaste {
    public static final class Span {
        public final int start, end;
        public final boolean display;
        Span(int start, int end, boolean display) {
            this.start = start;
            this.end = end;
            this.display = display;
        }
    }
    public final String text;
    public final List<Span> spans;

    private LatexPaste(String text, List<Span> spans) {
        this.text = text;
        this.spans = spans;
    }

    private static final Pattern COMMAND = Pattern.compile(
        "\\\\(?:[dt]?frac|sqrt|sum|prod|int|iint|oint|lim|log|ln|sin|cos|tan|exp|infty|alpha|beta|gamma|theta|pi|delta|sigma|lambda|omega|Delta|Sigma|partial|nabla|times|cdot|pm|leq|geq|neq|approx|rightarrow|left|right|vec|hat|bar|overline|mathrm|mathbf|mathbb|binom|begin|text)(?![a-zA-Z])");
    private static final Pattern POWER = Pattern.compile("[a-zA-Z0-9)}](?:\\^|_\\{)(?:\\{[^{}]+\\}|[a-zA-Z0-9+-])");

    private static boolean raw(String s) {
        if (s.isEmpty() || s.indexOf('$') >= 0 || s.indexOf(96) >= 0 || s.contains("://")
                || s.contains("\\[") || s.contains("\\(") || s.contains(":\\")) return false;
        if (!COMMAND.matcher(s).find() && !POWER.matcher(s).find()) return false;
        int depth = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\' && i + 1 < s.length() && "{}".indexOf(s.charAt(i+1)) >= 0) { i++; continue; }
            if (c == '{') depth++;
            if (c == '}' && --depth < 0) return false;
            if (depth == 0 && c > 127 && Character.isLetter(c) && Character.UnicodeScript.of(c) == Character.UnicodeScript.HAN) return false;
        }
        return depth == 0 && !s.matches("(?s).*\\b[A-Za-z]{3,}\\s+[A-Za-z]{3,}\\b.*");
    }

    private static int close(String s, int at, String token, boolean single) {
        for (int i = at; i < s.length(); i++) {
            if (single && s.charAt(i) == '\n') return -1;
            if (s.startsWith(token, i)) return i;
            if (s.charAt(i) == '\\') i++;
        }
        return -1;
    }

    /** Return null for ordinary text so the platform's native paste path stays intact. */
    public static LatexPaste parse(String source) {
        if (source.length() < 3 || source.length() > 200000) return null;
        if (source.indexOf('$') < 0 && source.indexOf('\\') < 0 && source.indexOf('^') < 0
                && source.indexOf("_{") < 0) return null;
        String s = source.replace("\r\n", "\n").replace('\r', '\n');
        StringBuilder out = new StringBuilder();
        List<Span> spans = new ArrayList<>();
        String trimmed = s.trim();
        // An environment copied without display fences must stay one formula, including row separators.
        if (trimmed.startsWith("\\begin{") && trimmed.length() < 8192) {
            int brace = trimmed.indexOf('}');
            if (brace > 7 && trimmed.endsWith("\\end{" + trimmed.substring(7, brace) + "}")) {
                String body = trimmed.replace('\n', ' ');
                spans.add(new Span(0, body.length(), true));
                return new LatexPaste(body, spans);
            }
        }
        for (int i = 0; i < s.length();) {
            if (spans.size() >= 256) return null;
            char c = s.charAt(i);
            if (c == 96) {
                int count = s.startsWith("\u0060\u0060\u0060", i) ? 3 : 1;
                int stop = s.indexOf(s.substring(i, i + count), i + count);
                int next = stop < 0 ? s.length() : stop + count;
                out.append(s, i, next);
                i = next;
                continue;
            }
            if (i == 0 || s.charAt(i-1) == '\n') {
                int end = s.indexOf('\n', i);
                if (end < 0) end = s.length();
                String line = s.substring(i, end);
                if (line.length() < 8192 && raw(line.trim())) {
                    int start = out.length();
                    out.append(line);
                    spans.add(new Span(start, out.length(), true));
                    i = end;
                    continue;
                }
            }
            String token = s.startsWith("$$", i) ? "$$" : c == '$' ? "$"
                    : s.startsWith("\\(", i) ? "\\)" : s.startsWith("\\[", i) ? "\\]" : null;
            if (token == null) {
                out.append(c);
                i++;
                if (c == '\\' && i < s.length() && (s.charAt(i) == '$' || s.charAt(i) == '\\')) out.append(s.charAt(i++));
                continue;
            }
            boolean single = token.length() == 1;
            int from = i + token.length();
            int end = close(s, from, token, single);
            if (end < 0) {
                if (!single) { out.append(s, i, s.length()); break; }
                out.append(c); i++; continue;
            }
            if (end == from || end - from > 8192 || (single &&
                    (Character.isWhitespace(s.charAt(from)) || Character.isWhitespace(s.charAt(end-1))
                    || (end+1 < s.length() && Character.isDigit(s.charAt(end+1)))))) {
                out.append(s, i, from); i = from; continue;
            }
            String body = s.substring(from, end).trim().replace('\n', ' ');
            if (body.isEmpty()) { out.append(s, i, end + token.length()); }
            else {
                int start = out.length();
                out.append(body);
                spans.add(new Span(start, out.length(), token.equals("$$") || token.equals("\\]")));
            }
            i = end + token.length();
        }
        return spans.isEmpty() ? null : new LatexPaste(out.toString(), spans);
    }
}
