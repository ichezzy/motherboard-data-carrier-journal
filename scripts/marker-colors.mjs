/**
 * Colours the markers in the text editor: each gap in its category's colour, the braces and rules dimmed.
 * Uses the browser's own highlights (CSS.highlights): nothing in the text or its HTML changes, and
 * where a browser doesn't know them the text simply stays plain. Colours: styles, ::highlight(mdcj-…).
 */
import { markerSpans } from "./syntax.mjs";

/** Every marker in the editor's document, with its positions there. */
export function markersIn(doc) {
  const found = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // One character per leaf (line break, image), so a place in the text is a place in the document.
    const text = node.textBetween(0, node.content.size, "\ufffc", "\ufffc");
    if (text.includes("{{")) {
      const at = pos + 1;
      for (const s of markerSpans(text)) {
        found.push({ ...s, from: at + s.from, to: at + s.to, textFrom: at + s.textFrom, textTo: at + s.textTo });
      }
    }
    return false;
  });
  return found;
}

export class MarkerColors {
  /** @type {{highlight: Highlight, range: Range}[]} */
  #painted = [];

  /** Colour the markers as the text is now. */
  paint(view) {
    this.clear();
    // The editor's own window: Foundry can move an application into a separate one.
    const win = view.dom.ownerDocument.defaultView;
    if (!win?.CSS?.highlights || !win.Highlight) return;
    const add = (name, from, to, priority = 0) => {
      if (to <= from) return;
      let highlight = win.CSS.highlights.get(name);
      if (!highlight) {
        highlight = new win.Highlight();
        highlight.priority = priority;
        win.CSS.highlights.set(name, highlight);
      }
      const range = view.dom.ownerDocument.createRange();
      const start = view.domAtPos(from);
      const end = view.domAtPos(to);
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
      highlight.add(range);
      this.#painted.push({ highlight, range });
    };
    for (const m of markersIn(view.state.doc)) {
      if (m.kind === "value") {
        add("mdcj-value", m.from, m.to);
        continue;
      }
      add(`mdcj-${m.art ?? "unknown"}`, m.textFrom, m.textTo);
      add("mdcj-syntax", m.from, m.textFrom, 1);
      add("mdcj-syntax", m.textTo, m.to, 1);
    }
  }

  clear() {
    for (const { highlight, range } of this.#painted) highlight.delete(range);
    this.#painted = [];
  }
}
