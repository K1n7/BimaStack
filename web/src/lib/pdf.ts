// A small PDF writer with no dependencies: A4 pages, the two standard Helvetica fonts, text, rules,
// rounded rectangles and filled SVG paths. Enough for notes and receipts, and small enough to read.
// Coordinates are in points from the top-left of the page; the writer flips them for PDF.
import { HELVETICA, HELVETICA_BOLD } from './pdf-metrics';

export const A4 = { width: 595.28, height: 841.89 };
export type Font = 'regular' | 'bold';
export type Rgb = readonly [number, number, number];

export function rgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as unknown as Rgb;
}

// Unicode → WinAnsi (cp1252). Latin-1 maps to itself; these are the cp1252 extras.
const CP1252: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
  0x2212: 0x96, // minus sign → en dash, which is digit-wide in Helvetica
  0x202f: 0x20, 0x2009: 0x20, 0x2007: 0x20, // thin and narrow spaces from number formatting
  0x2192: 0x3e, // →
};

/** The WinAnsi byte for each character; anything the standard fonts cannot show becomes "?". */
export function winAnsi(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x20 && c <= 0x7e) out.push(c);
    else if (CP1252[c] !== undefined) out.push(CP1252[c]);
    else if (c >= 0xa0 && c <= 0xff) out.push(c);
    else if (c === 0x0a || c === 0x09) out.push(0x20);
    else out.push(0x3f);
  }
  return out;
}

export function textWidth(text: string, size: number, font: Font = 'regular'): number {
  const w = font === 'bold' ? HELVETICA_BOLD : HELVETICA;
  return winAnsi(text).reduce((a, b) => a + (w[b] ?? 556), 0) * size / 1000;
}

/** Shortens text with an ellipsis so it fits the width. */
export function fit(text: string, width: number, size: number, font: Font = 'regular'): string {
  if (textWidth(text, size, font) <= width) return text;
  let t = text;
  while (t.length > 1 && textWidth(t + '…', size, font) > width) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

/** Breaks text into lines no wider than width, at spaces where it can. */
export function wrap(text: string, width: number, size: number, font: Font = 'regular'): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, size, font) <= width || !line) line = next;
      else { lines.push(line); line = word; }
      while (textWidth(line, size, font) > width && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && textWidth(line.slice(0, cut), size, font) > width) cut--;
        lines.push(line.slice(0, cut)); line = line.slice(cut);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** A PDF literal string: ASCII only, with brackets, backslashes and high bytes escaped. */
export function pdfString(text: string): string {
  let s = '(';
  for (const b of winAnsi(text)) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) s += '\\' + String.fromCharCode(b);
    else if (b < 0x20 || b > 0x7e) s += '\\' + b.toString(8).padStart(3, '0');
    else s += String.fromCharCode(b);
  }
  return s + ')';
}

const n = (x: number) => (Math.round(x * 100) / 100).toString();
const color = (c: Rgb, op: 'rg' | 'RG') => `${n(c[0])} ${n(c[1])} ${n(c[2])} ${op}`;

export interface TextOptions { size?: number; font?: Font; color?: Rgb; align?: 'left' | 'right' | 'center' }

export class PdfPage {
  readonly ops: string[] = [];
  constructor(readonly width = A4.width, readonly height = A4.height) {}
  private y(top: number) { return this.height - top; }

  /** Writes one line of text with its baseline at y. */
  text(x: number, y: number, text: string, o: TextOptions = {}) {
    const size = o.size ?? 10;
    const font = o.font ?? 'regular';
    const w = o.align && o.align !== 'left' ? textWidth(text, size, font) : 0;
    const left = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
    this.ops.push(`BT /${font === 'bold' ? 'F2' : 'F1'} ${n(size)} Tf ${color(o.color ?? [0, 0, 0], 'rg')} ${n(left)} ${n(this.y(y))} Td ${pdfString(text)} Tj ET`);
    return this;
  }

  line(x1: number, y1: number, x2: number, y2: number, stroke: Rgb, width = 0.5) {
    this.ops.push(`${color(stroke, 'RG')} ${n(width)} w ${n(x1)} ${n(this.y(y1))} m ${n(x2)} ${n(this.y(y2))} l S`);
    return this;
  }

  /** A rectangle with rounded corners (r = 0 for square). Filled, stroked, or both. */
  rect(x: number, y: number, w: number, h: number, o: { r?: number; fill?: Rgb; stroke?: Rgb; lineWidth?: number } = {}) {
    const r = Math.min(o.r ?? 0, w / 2, h / 2);
    const k = r * 0.5523;
    const X = x, Y = this.y(y + h); // bottom-left in PDF space
    const p: string[] = [];
    if (r <= 0) p.push(`${n(X)} ${n(Y)} ${n(w)} ${n(h)} re`);
    else {
      p.push(`${n(X + r)} ${n(Y)} m`, `${n(X + w - r)} ${n(Y)} l`,
        `${n(X + w - r + k)} ${n(Y)} ${n(X + w)} ${n(Y + r - k)} ${n(X + w)} ${n(Y + r)} c`,
        `${n(X + w)} ${n(Y + h - r)} l`,
        `${n(X + w)} ${n(Y + h - r + k)} ${n(X + w - r + k)} ${n(Y + h)} ${n(X + w - r)} ${n(Y + h)} c`,
        `${n(X + r)} ${n(Y + h)} l`,
        `${n(X + r - k)} ${n(Y + h)} ${n(X)} ${n(Y + h - r + k)} ${n(X)} ${n(Y + h - r)} c`,
        `${n(X)} ${n(Y + r)} l`,
        `${n(X)} ${n(Y + r - k)} ${n(X + r - k)} ${n(Y)} ${n(X + r)} ${n(Y)} c`, 'h');
    }
    const paint = o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S';
    this.ops.push([o.fill ? color(o.fill, 'rg') : '', o.stroke ? `${color(o.stroke, 'RG')} ${n(o.lineWidth ?? 0.5)} w` : '', ...p, paint].filter(Boolean).join(' '));
    return this;
  }

  /** Fills an SVG path (absolute M, L, H, V, Q, C and Z only), placed at (x, y) and scaled. */
  svgPath(d: string, x: number, y: number, scale: number, fill: Rgb) {
    const ops = svgPathToPdf(d, (px, py) => [x + px * scale, this.y(y + py * scale)]);
    this.ops.push(`${color(fill, 'rg')} ${ops} f`);
    return this;
  }
}

/** Converts absolute SVG path commands to PDF path operators through a point transform. */
export function svgPathToPdf(d: string, tf: (x: number, y: number) => [number, number]): string {
  const tokens = d.match(/[MLHVQCZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
  const out: string[] = [];
  let i = 0, cmd = '', cx = 0, cy = 0, sx = 0, sy = 0;
  const num = () => Number(tokens[i++]);
  const pt = (x: number, y: number) => tf(x, y).map(n).join(' ');
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    if (/[a-z]/.test(cmd) && cmd !== 'z') throw new Error(`Relative path command ${cmd} is not supported`);
    switch (cmd) {
      case 'M': cx = sx = num(); cy = sy = num(); out.push(`${pt(cx, cy)} m`); cmd = 'L'; break;
      case 'L': cx = num(); cy = num(); out.push(`${pt(cx, cy)} l`); break;
      case 'H': cx = num(); out.push(`${pt(cx, cy)} l`); break;
      case 'V': cy = num(); out.push(`${pt(cx, cy)} l`); break;
      case 'Q': {
        const qx = num(), qy = num(), x = num(), y = num();
        const c1x = cx + (2 / 3) * (qx - cx), c1y = cy + (2 / 3) * (qy - cy);
        const c2x = x + (2 / 3) * (qx - x), c2y = y + (2 / 3) * (qy - y);
        out.push(`${pt(c1x, c1y)} ${pt(c2x, c2y)} ${pt(x, y)} c`); cx = x; cy = y; break;
      }
      case 'C': {
        const a = [num(), num(), num(), num(), num(), num()];
        out.push(`${pt(a[0], a[1])} ${pt(a[2], a[3])} ${pt(a[4], a[5])} c`); cx = a[4]; cy = a[5]; break;
      }
      case 'Z': case 'z': out.push('h'); cx = sx; cy = sy; break;
      default: throw new Error(`Unexpected path data at ${tokens[i]}`);
    }
  }
  return out.join(' ');
}

export interface PdfInfo { title: string; author?: string; subject?: string; created: Date }

/** PDF date string in East Africa Time, which has no daylight saving. */
export function pdfDate(d: Date): string {
  const t = new Date(d.getTime() + 3 * 3600_000);
  const p = (v: number) => String(v).padStart(2, '0');
  return `D:${t.getUTCFullYear()}${p(t.getUTCMonth() + 1)}${p(t.getUTCDate())}${p(t.getUTCHours())}${p(t.getUTCMinutes())}${p(t.getUTCSeconds())}+03'00'`;
}

export class PdfDocument {
  readonly pages: PdfPage[] = [];
  constructor(readonly info: PdfInfo) {}
  addPage() { const p = new PdfPage(); this.pages.push(p); return p; }

  /** The finished file. Every byte is ASCII except the binary marker on line two. */
  toBytes(): Uint8Array<ArrayBuffer> {
    const objs: string[] = [];
    const add = (body: string) => { objs.push(body); return objs.length; };
    const catalog = add('');
    const pages = add('');
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids: number[] = [];
    for (const p of this.pages) {
      const stream = p.ops.join('\n');
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${n(p.width)} ${n(p.height)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`));
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`;
    objs[pages - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    const when = pdfString(pdfDate(this.info.created));
    const info = add(`<< /Title ${pdfString(this.info.title)} /Author ${pdfString(this.info.author ?? 'BimaStack')}${this.info.subject ? ` /Subject ${pdfString(this.info.subject)}` : ''} /Producer (BimaStack) /CreationDate ${when} /ModDate ${when} >>`);

    let out = '%PDF-1.4\n%âãÏÓ\n';
    const offsets: number[] = [];
    objs.forEach((body, k) => { offsets.push(out.length); out += `${k + 1} 0 obj\n${body}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length);
    for (let k = 0; k < out.length; k++) bytes[k] = out.charCodeAt(k) & 0xff;
    return bytes;
  }
}

/** Hands a finished PDF to the browser as a download. */
export function downloadPdf(bytes: Uint8Array<ArrayBuffer>, filename: string) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
