package com.xnotes.core;

import com.xnotes.core.text.LatexPaste;
public class LatexChecksTest {
 @org.junit.Test public void clipboardCases() {
    int count=0;
    String[][] cases = {
      {"\\begin{aligned}\na&=1\\\\\nb&=2\n\\end{aligned}","\\begin{aligned} a&=1\\\\ b&=2 \\end{aligned}","1"},
      {"\\[  x_1 \\]", "x_1","1"},
      {"使用变量 foo_bar 和版本 6.2.0", null},
      {"\u0060\u0060\u0060txt\n$x^2$\n\u0060\u0060\u0060", null},
      {"a^2+b^2=c^2","a^2+b^2=c^2","1"},
      {"$x^2$","x^2","1"}, {"中文 \\(a+b\\) 等于 $b+a$。","中文 a+b 等于 b+a。","2"},
      {"$$\\sum_{i=1}^n i$$","\\sum_{i=1}^n i","1"},
      {"\\[ \n\\frac{a}{b}\n\\]", "\\frac{a}{b}", "1"},
      {"E=mc^2","E=mc^2","1"}, {"\\sqrt{x}","\\sqrt{x}","1"},
      {"\\frac{1}{2}","\\frac{1}{2}","1"},
      {"🖊️ 第1题\n$x^2$，$y^2$","🖊️ 第1题\nx^2，y^2","2"},
      {"价格 $12 和 $15",null},{"hello",null},{"\\$5.00",null},{"$x+1",null},
      {"C:\\text\\hi",null},{"\\frac{x",null},{"\u0060$x^2$\u0060",null},
      {"\\begin{matrix}a&b\\\\c&d\\end{matrix}","\\begin{matrix}a&b\\\\c&d\\end{matrix}","1"},
      {"$a$ + $b$ = $c$","a + b = c","3"},
      {"x_{1}+x_{2}","x_{1}+x_{2}","1"}, {"$x$ and $y$","x and y","2"}
    };
    for(String[] c: cases){
      var a=LatexPaste.parse(c[0]);
      if(c[1]==null ? a!=null : a==null || !a.text.equals(c[1]) || a.spans.size()!=Integer.parseInt(c[2])) throw new AssertionError(c[0]);
      if(a!=null) for (var sp:a.spans) if(sp.start>=sp.end || sp.end>a.text.length()) throw new AssertionError("offset");
      count++;
    }
    System.out.println("Passed "+count+" math clipboard cases.");
 }
}
