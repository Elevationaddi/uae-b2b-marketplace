import {
  FULFILMENT_MODES,
  MAX_QUANTITY,
  QUANTITY_UNITS,
  productContentFields,
  validateSkuPricing,
} from '@app/contracts';
import { parseCsv } from '@app/db';
import { looksLikeZip, readXlsxRows, XlsxError } from './xlsx-reader';

/**
 * P1-09 supplier bulk product import: template columns and row validation (no database access).
 * A file is imported only when every row is valid; products are created as drafts and still need
 * images and moderation review before anything is published.
 */
export const IMPORT_COLUMNS = [
  'sku_code',
  'title_en',
  'title_ar',
  'description_en',
  'description_ar',
  'category',
  'mode',
  'unit',
  'price_aed',
  'moq',
  'order_increment',
  'stock',
  'lead_time_min_days',
  'lead_time_max_days',
  'country_of_origin',
] as const;
const REQUIRED = ['sku_code', 'title_en', 'category'] as const;

export const IMPORT_MAX_ROWS = 500;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;

export type ImportRow = {
  line: number;
  skuCode: string;
  titleEn: string;
  titleAr: string | null;
  descriptionEn: string;
  descriptionAr: string | null;
  categorySlug: string;
  mode: (typeof FULFILMENT_MODES)[number];
  unit: (typeof QUANTITY_UNITS)[number];
  /** null: price on request (QUOTE_ONLY). */
  priceFils: bigint | null;
  moq: number;
  orderIncrement: number;
  stock: number;
  leadMin: number | null;
  leadMax: number | null;
  country: string | null;
};
export type ImportRowError = { row: number; field: string; problem: string };

/**
 * AED amount with up to two decimals, converted to fils without floating point. Spreadsheet
 * floating-point artefacts such as 12.349999999999999 or 12.350000000001 are rounded to cents.
 */
export function aedToFils(raw: string): bigint | null {
  const s = raw.trim().replace(/^AED\s*/i, '');
  let m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  if (m) return BigInt(m[1]!) * 100n + BigInt((m[2] ?? '').padEnd(2, '0'));
  m = /^(\d{1,9})\.(\d{2})(9{6,}\d?|0{6,}\d?)$/.exec(s);
  if (!m) return null;
  const cents = BigInt(m[1]!) * 100n + BigInt(m[2]!);
  return m[3]!.startsWith('9') ? cents + 1n : cents;
}

function intCell(raw: string, def: number | null, min: number, max: number): number | null | 'bad' {
  const s = raw.trim();
  if (s === '') return def;
  // Spreadsheets may write whole numbers as "10.0".
  const m = /^(\d{1,9})(?:\.0+)?$/.exec(s);
  if (!m) return 'bad';
  const n = Number(m[1]);
  return n < min || n > max ? 'bad' : n;
}

/** Read an uploaded CSV or XLSX file into text rows (header first). */
export function readImportFile(buf: Buffer): string[][] | 'unreadable' {
  try {
    if (looksLikeZip(buf)) return readXlsxRows(buf, IMPORT_MAX_ROWS + 1);
    const text = buf.toString('utf8').replace(/^\uFEFF/, '');
    if (text.includes('\u0000')) return 'unreadable';
    return parseCsv(text, true);
  } catch (e) {
    if (e instanceof XlsxError) return 'unreadable';
    throw e;
  }
}

export function validateImportRows(input: string[][]): {
  rows: ImportRow[];
  errors: ImportRowError[];
} {
  let cells = input;
  const errors: ImportRowError[] = [];
  const rows: ImportRow[] = [];
  const header = (cells[0] ?? []).map((h) => h.trim().toLowerCase());
  const index = new Map(header.map((h, i) => [h, i]));
  for (const c of REQUIRED)
    if (!index.has(c)) errors.push({ row: 1, field: c, problem: 'missing_column' });
  for (const h of header)
    if (h && !(IMPORT_COLUMNS as readonly string[]).includes(h))
      errors.push({ row: 1, field: h, problem: 'unknown_column' });
  if (errors.length) return { rows, errors };
  const blank = (r: string[]) => !r.some((c) => c.trim() !== '');
  while (cells.length > 1 && blank(cells[cells.length - 1]!)) cells = cells.slice(0, -1);
  const body = cells.slice(1);
  if (body.filter((r) => !blank(r)).length === 0)
    return { rows, errors: [{ row: 1, field: 'file', problem: 'empty' }] };
  if (body.filter((r) => !blank(r)).length > IMPORT_MAX_ROWS)
    return { rows, errors: [{ row: 1, field: 'file', problem: 'too_many_rows' }] };

  const seen = new Map<string, number>();
  body.forEach((r, i) => {
    const line = i + 2;
    if (blank(r)) return;
    const get = (c: (typeof IMPORT_COLUMNS)[number]) => {
      const at = index.get(c);
      return at === undefined ? '' : (r[at] ?? '').trim();
    };
    const bad = (field: string, problem: string) => errors.push({ row: line, field, problem });
    const before = errors.length;

    const skuCode = get('sku_code');
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/.test(skuCode)) bad('sku_code', 'format');
    else if (seen.has(skuCode.toLowerCase())) bad('sku_code', 'duplicate_in_file');
    else seen.set(skuCode.toLowerCase(), line);

    const content = (
      field: keyof typeof productContentFields,
      value: string,
    ): string | null | undefined => {
      const r2 = productContentFields[field].safeParse(value === '' ? null : value);
      if (!r2.success) {
        bad(field, r2.error.issues[0]?.message ?? 'invalid');
        return undefined;
      }
      return r2.data as string | null;
    };
    const titleEn = get('title_en');
    if (titleEn === '') bad('title_en', 'required');
    else content('title_en', titleEn);
    const titleAr = get('title_ar') ? content('title_ar', get('title_ar')) : null;
    const descriptionEn = get('description_en');
    if (descriptionEn.length > 8000) bad('description_en', 'max');
    const descriptionAr = get('description_ar')
      ? content('description_ar', get('description_ar'))
      : null;
    const categorySlug = get('category').toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(categorySlug)) bad('category', 'required');

    const modeRaw = (get('mode') || 'READY_STOCK').toUpperCase().replace(/[\s-]/g, '_');
    const mode = (FULFILMENT_MODES as readonly string[]).includes(modeRaw)
      ? (modeRaw as ImportRow['mode'])
      : (bad('mode', 'invalid'), 'READY_STOCK');
    const unitRaw = (get('unit') || 'PIECE').toUpperCase();
    const unit = (QUANTITY_UNITS as readonly string[]).includes(unitRaw)
      ? (unitRaw as ImportRow['unit'])
      : (bad('unit', 'invalid'), 'PIECE');

    let priceFils: bigint | null = null;
    if (get('price_aed') !== '') {
      priceFils = aedToFils(get('price_aed'));
      if (priceFils === null || priceFils <= 0n) bad('price_aed', 'format');
    }
    const moq = intCell(get('moq'), 1, 1, MAX_QUANTITY);
    if (moq === 'bad') bad('moq', 'invalid');
    const inc = intCell(get('order_increment'), 1, 1, MAX_QUANTITY);
    if (inc === 'bad') bad('order_increment', 'invalid');
    const stock = intCell(get('stock'), 0, 0, 10_000_000);
    if (stock === 'bad') bad('stock', 'invalid');
    else if (stock && mode !== 'READY_STOCK') bad('stock', 'ready_stock_only');
    const leadMin = intCell(get('lead_time_min_days'), null, 0, 365);
    if (leadMin === 'bad') bad('lead_time_min_days', 'invalid');
    const leadMax = intCell(get('lead_time_max_days'), null, 0, 365);
    if (leadMax === 'bad') bad('lead_time_max_days', 'invalid');
    if (typeof leadMin === 'number' && typeof leadMax === 'number' && leadMax < leadMin)
      bad('lead_time_max_days', 'before_min');
    const country = get('country_of_origin')
      ? content('country_of_origin', get('country_of_origin'))
      : null;

    if (priceFils !== null && typeof moq === 'number' && typeof inc === 'number') {
      const pe = validateSkuPricing('FIXED', {
        moq,
        order_increment: inc,
        tiers: [{ min_qty: moq, unit_price_fils: priceFils.toString() }],
      });
      for (const k of Object.keys(pe)) bad(k.startsWith('tiers') ? 'price_aed' : k, pe[k]!);
    }
    if (errors.length > before) return;
    rows.push({
      line,
      skuCode,
      titleEn,
      titleAr: titleAr ?? null,
      descriptionEn,
      descriptionAr: descriptionAr ?? null,
      categorySlug,
      mode,
      unit,
      priceFils,
      moq: moq as number,
      orderIncrement: inc as number,
      stock: stock as number,
      leadMin: leadMin as number | null,
      leadMax: leadMax as number | null,
      country: (country as string | null) ?? null,
    });
  });
  return { rows, errors };
}

/** Template with the header and two fictional example rows. */
export function importTemplateCsv(): string {
  const rows = [
    IMPORT_COLUMNS.join(','),
    'CTN-DW-40,Double-wall carton 40 cm,كرتون مزدوج 40 سم,Five-ply corrugated shipping carton.,,boxes-cartons,READY_STOCK,CARTON,12.50,10,10,500,,,AE',
    'LBL-CUSTOM,Custom printed labels,,Printed to your artwork.,,labels-printing,MADE_TO_ORDER,ROLL,,20,5,,7,14,AE',
  ];
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}
