import { inflateRawSync } from 'node:zlib';

/**
 * Minimal, size-limited reader for the first worksheet of an .xlsx file (Office Open XML), used by
 * the supplier bulk product import. It reads cell text only (shared strings, inline strings,
 * numbers and booleans as written in the file); formulas are read as their cached value and dates
 * are left as Excel serial numbers. No macros, external links or other parts are read.
 *
 * Limits guard against zip bombs: at most 2,000 zip entries, 8 MB per inflated part.
 */
export class XlsxError extends Error {}

const MAX_ENTRIES = 2000;
const MAX_PART = 8 * 1024 * 1024;

type Entry = { name: string; method: number; compSize: number; size: number; offset: number };

function entries(buf: Buffer): Map<string, Entry> {
  // End of central directory: last 22..65,557 bytes.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new XlsxError('not_xlsx');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  if (count > MAX_ENTRIES) throw new XlsxError('too_large');
  const out = new Map<string, Entry>();
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new XlsxError('not_xlsx');
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    out.set(name, { name, method, compSize, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function read(buf: Buffer, all: Map<string, Entry>, name: string): string | null {
  const e = all.get(name);
  if (!e) return null;
  if (e.size > MAX_PART) throw new XlsxError('too_large');
  const h = e.offset;
  if (h + 30 > buf.length || buf.readUInt32LE(h) !== 0x04034b50) throw new XlsxError('not_xlsx');
  const start = h + 30 + buf.readUInt16LE(h + 26) + buf.readUInt16LE(h + 28);
  const data = buf.subarray(start, start + e.compSize);
  if (e.method === 0) return data.toString('utf8');
  if (e.method !== 8) throw new XlsxError('not_xlsx');
  try {
    return inflateRawSync(data, { maxOutputLength: MAX_PART }).toString('utf8');
  } catch {
    throw new XlsxError('not_xlsx');
  }
}

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, g: string) => {
    if (g === 'amp') return '&';
    if (g === 'lt') return '<';
    if (g === 'gt') return '>';
    if (g === 'quot') return '"';
    if (g === 'apos') return "'";
    const code = g.startsWith('#x') ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

/** Text of every <t> element inside a fragment (rich text runs are joined). */
function texts(fragment: string): string {
  let out = '';
  for (const m of fragment.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += decode(m[1]!);
  return out;
}

function columnIndex(ref: string): number {
  const letters = /^([A-Z]+)/.exec(ref)?.[1] ?? '';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function firstSheetPath(buf: Buffer, all: Map<string, Entry>): string {
  const wb = read(buf, all, 'xl/workbook.xml');
  const rels = read(buf, all, 'xl/_rels/workbook.xml.rels');
  if (wb && rels) {
    const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1];
    if (rid) {
      for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
        const tag = m[0];
        if (tag.includes(`Id="${rid}"`)) {
          const target = /Target="([^"]+)"/.exec(tag)?.[1];
          if (target) return target.startsWith('/') ? target.slice(1) : `xl/${target}`;
        }
      }
    }
  }
  return 'xl/worksheets/sheet1.xml';
}

/** Rows of the first worksheet as text cells, indexed by sheet row (gaps are empty rows). */
export function readXlsxRows(buf: Buffer, maxRows: number): string[][] {
  const all = entries(buf);
  const shared: string[] = [];
  const sst = read(buf, all, 'xl/sharedStrings.xml');
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(texts(m[1]!));
  const sheet = read(buf, all, firstSheetPath(buf, all));
  if (!sheet) throw new XlsxError('not_xlsx');
  const rows: string[][] = [];
  for (const rm of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row: string[] = [];
    const rowNo = Number(/\br="(\d+)"/.exec(rm[1]!)?.[1] ?? rows.length + 1);
    if (rowNo > maxRows + 1) break;
    while (rows.length < rowNo - 1) rows.push([]);
    for (const cm of (rm[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1]!;
      const body = cm[2] ?? '';
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const type = /\bt="([a-zA-Z]+)"/.exec(attrs)?.[1] ?? 'n';
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value = '';
      if (type === 's') value = v !== undefined ? (shared[Number(v)] ?? '') : '';
      else if (type === 'inlineStr') value = texts(body);
      else if (type === 'b') value = v === '1' ? 'TRUE' : v === '0' ? 'FALSE' : '';
      else value = v !== undefined ? decode(v) : '';
      const col = ref ? columnIndex(ref) : row.length;
      if (col < 0 || col > 200) continue;
      while (row.length < col) row.push('');
      row[col] = value;
    }
    rows.push(row);
  }
  while (rows.length && !rows[rows.length - 1]!.some((c) => c.trim() !== '')) rows.pop();
  return rows;
}

/** A buffer starts like a zip file (an .xlsx is a zip). */
export const looksLikeZip = (buf: Buffer) => buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50;
