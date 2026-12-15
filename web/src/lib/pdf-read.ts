// Reads the text of a PDF in this browser with Mozilla's PDF.js, loaded only when someone opens a PDF, so the
// app stays light for everyone else. Typed text comes out line by line, and filled-in values of a fillable form
// come out as "Field: value" lines. A scan or photo has no text to read; the caller says so instead of guessing.

export interface PdfText { text: string; pages: number; read: number; fields: number; scanned: boolean }
interface Item { str: string; x: number; y: number; w: number }

/** Joins positioned text into lines, top to bottom and left to right, with a space where there was a gap. */
export function linesFromItems(items: Item[]): string[] {
  const rows: { y: number; items: Item[] }[] = [];
  for (const it of items) {
    if (!it.str) continue;
    const row = rows.find((r) => Math.abs(r.y - it.y) <= 2);
    if (row) row.items.push(it); else rows.push({ y: it.y, items: [it] });
  }
  return rows.sort((a, b) => b.y - a.y).map((r) => {
    const sorted = r.items.sort((a, b) => a.x - b.x);
    let line = '';
    let end = -Infinity;
    for (const it of sorted) {
      const gap = it.x - end;
      if (line && gap > 1.5 && !line.endsWith(' ') && !it.str.startsWith(' ')) line += gap > 24 ? '  ' : ' ';
      line += it.str;
      end = it.x + it.w;
    }
    return line.replace(/[ \t]{3,}/g, '  ').trimEnd();
  }).filter((l) => l.trim());
}

/** A form field's label and value as a line, or null if it holds nothing worth reading. */
export function fieldLine(a: { subtype?: string; fieldName?: string; alternativeText?: string; fieldValue?: unknown; checkBox?: boolean; radioButton?: boolean; buttonValue?: string }): string | null {
  if (a.subtype !== 'Widget' || !a.fieldName) return null;
  const label = (a.alternativeText || a.fieldName).replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (a.checkBox || a.radioButton) {
    const on = a.fieldValue && a.fieldValue !== 'Off' && (!a.radioButton || a.fieldValue === a.buttonValue);
    return on ? `${label}: Yes` : null;
  }
  const v = Array.isArray(a.fieldValue) ? a.fieldValue.join(', ') : typeof a.fieldValue === 'string' ? a.fieldValue : '';
  return v.trim() ? `${label}: ${v.trim()}` : null;
}

export class PdfReadError extends Error {}

/** Reads up to `maxPages` pages. Throws PdfReadError with a message to show when the file cannot be read. */
export async function readPdfText(data: ArrayBuffer, maxPages = 20): Promise<PdfText> {
  const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const task = getDocument({ data: new Uint8Array(data), enableXfa: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    const name = (e as { name?: string })?.name;
    await task.destroy();
    throw new PdfReadError(name === 'PasswordException' ? 'This PDF is protected with a password. Save an unprotected copy and try again.' : 'This file could not be read as a PDF.');
  }
  try {
    const lines: string[] = [];
    let fields = 0;
    const read = Math.min(doc.numPages, maxPages);
    for (let i = 1; i <= read; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const items: Item[] = [];
      for (const it of content.items) if ('str' in it) items.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width });
      lines.push(...linesFromItems(items));
      for (const a of await page.getAnnotations()) { const l = fieldLine(a); if (l) { lines.push(l); fields++; } }
    }
    const text = lines.join('\n').slice(0, 40_000);
    return { text, pages: doc.numPages, read, fields, scanned: text.replace(/\s/g, '').length < 20 };
  } finally {
    await task.destroy();
  }
}

/** Reads a chosen file as text: PDFs through PDF.js, anything else as plain text. */
export async function readTextFile(file: File): Promise<{ text: string; note?: string }> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf) return { text: (await file.text()).slice(0, 20_000) };
  const r = await readPdfText(await file.arrayBuffer());
  if (r.scanned) throw new PdfReadError(`${file.name} has no text to read: it looks like a scan or a photo. Type or paste its text instead.`);
  const notes = [r.read < r.pages ? `Read the first ${r.read} of ${r.pages} pages.` : '', r.fields ? `${r.fields} filled-in form field${r.fields === 1 ? '' : 's'} included.` : ''].filter(Boolean);
  return { text: r.text, note: notes.join(' ') || undefined };
}
