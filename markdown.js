// Tiny, dependency-free Markdown renderer. All input is HTML-escaped first,
// so model output can never inject markup or scripts.
(function () {
  const esc = (s) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  function inline(text) {
    return text
      .split(/(`[^`\n]+`)/)
      .map((part, i) => {
        if (i % 2 === 1) return "<code>" + esc(part.slice(1, -1)) + "</code>";
        let s = esc(part);
        s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
        s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
        s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
        s = s.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
        return s;
      })
      .join("");
  }

  function codeBlock(lang, code) {
    const label = lang ? esc(lang) : "code";
    return (
      '<div class="codeblock"><div class="codeblock-head"><span>' + label +
      '</span><button type="button" data-copy>Copy</button></div><pre><code>' +
      esc(code.replace(/\n$/, "")) + "</code></pre></div>"
    );
  }

  function render(src) {
    const blocks = [];
    // Pull out fenced code first; an unterminated fence (mid-stream) runs to the end.
    const text = src.replace(/```([\w+-]*)[^\S\n]*\n?([\s\S]*?)(?:```|$)/g, (_, lang, code) => {
      blocks.push(codeBlock(lang, code));
      return "\n\u0000" + (blocks.length - 1) + "\u0000\n";
    });

    const lines = text.split("\n");
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      const ph = line.match(/^\u0000(\d+)\u0000$/);
      if (ph) { out.push(blocks[+ph[1]]); i++; continue; }

      const h = line.match(/^(#{1,4})\s+(.*)$/);
      if (h) { out.push("<h" + h[1].length + ">" + inline(h[2]) + "</h" + h[1].length + ">"); i++; continue; }

      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push("<hr>"); i++; continue; }

      if (/^\s*>/.test(line)) {
        const q = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ""));
        out.push("<blockquote>" + inline(q.join(" ")) + "</blockquote>");
        continue;
      }

      const ul = /^\s*[-*+]\s+/, ol = /^\s*\d+[.)]\s+/;
      if (ul.test(line) || ol.test(line)) {
        const ordered = ol.test(line);
        const re = ordered ? ol : ul;
        const items = [];
        while (i < lines.length && re.test(lines[i])) items.push(inline(lines[i++].replace(re, "")));
        const tag = ordered ? "ol" : "ul";
        out.push("<" + tag + ">" + items.map((x) => "<li>" + x + "</li>").join("") + "</" + tag + ">");
        continue;
      }

      const para = [];
      while (
        i < lines.length && lines[i].trim() &&
        !/^(#{1,4}\s|\s*>|\s*[-*+]\s|\s*\d+[.)]\s)/.test(lines[i]) &&
        !/^\u0000\d+\u0000$/.test(lines[i])
      ) para.push(lines[i++]);
      out.push("<p>" + para.map(inline).join("<br>") + "</p>");
    }
    return out.join("");
  }

  window.renderMarkdown = render;
})();
