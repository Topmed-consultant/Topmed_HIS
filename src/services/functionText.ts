const MARK = /^\s*(?:(?:\d{1,2}\s*[.)]?\s*)?[•●▪■◦·]\s*|(?:[*–—-]|o|\d{1,2}[.)])\s+)/i;     // glyph bullets can touch the word ("●Staff"); "o", dashes and numbers need a space     // "o " is how Word's sub-bullets arrive in the source sheet

/** A function written on several lines becomes a lead-in plus clean points. */
export function parseFunctionText(text: string): { lead: string; items: string[] } {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const unquote = (l: string) => (l.startsWith('"') && l.indexOf('"', 1) < 0 ? l.slice(1).trim() : l);   // a stray opening quote left by the source sheet
  if (lines.length <= 1) return { lead: unquote(lines[0] ?? ''), items: [] };
  const strip = (l: string) => l.replace(MARK, '').replace(/\s{2,}/g, ' ').trim();
  return MARK.test(lines[0]) ? { lead: '', items: lines.map(strip) } : { lead: unquote(lines[0]), items: lines.slice(1).map(strip) };
}
