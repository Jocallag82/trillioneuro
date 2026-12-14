// Minimal, dependency-free reading of Word (.docx) files: a docx is a zip archive whose
// word/document.xml holds the text. Only what the council list parsers need: paragraphs made
// of runs, each run flagged bold or not, with tabs and line breaks kept as \t and \n.
import zlib from 'node:zlib';

const MAX_ENTRY = 50 * 1024 * 1024;

/** Returns one file from a zip archive, or null if it is not there. Throws on a damaged archive. */
export function readZipEntry(buf: Buffer, name: string): Buffer | null {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip archive');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('damaged zip directory');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + nlen) === name) {
      if (usize > MAX_ENTRY) throw new Error('zip entry too large');
      if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new Error('damaged zip entry');
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + csize);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY });
      throw new Error(`unsupported zip compression method ${method}`);
    }
    p += 46 + nlen + xlen + clen;
  }
  return null;
}

export type Run = { bold: boolean; text: string };

const decode = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&');

function isBold(rPr: string): boolean {
  const m = /<w:b(?:\s+w:val="([^"]*)")?\s*\/>/.exec(rPr);
  return !!m && !['0', 'false', 'off'].includes((m[1] ?? 'true').toLowerCase());
}

/** The body's paragraphs, in order, as runs. Text inside tables is included paragraph by paragraph. */
export function docxParagraphs(documentXml: string): Run[][] {
  const body = documentXml.slice(Math.max(0, documentXml.indexOf('<w:body')));
  const out: Run[][] = [];
  for (const p of body.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const runs: Run[] = [];
    for (const r of p[0].matchAll(/<w:r[ >]([\s\S]*?)<\/w:r>/g)) {
      const inner = r[1];
      const rPr = /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(inner)?.[0] ?? '';
      let text = '';
      for (const t of inner.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr)\s*\/>/g)) {
        text += t[1] !== undefined ? decode(t[1]) : t[2] === 'tab' ? '\t' : '\n';
      }
      if (text) runs.push({ bold: isBold(rPr), text });
    }
    out.push(runs);
  }
  return out;
}

export function docxText(paragraph: Run[]): string {
  return paragraph.map((r) => r.text).join('').replace(/\s+/g, ' ').trim();
}
