import { filsToDecimal, type PriceTypeValue } from '@app/contracts';
import { aedToFils } from './bulk-import';

/**
 * Supplier bulk stock and price update (founder Phase 9 message, section 6). The file is the
 * catalogue export edited in a spreadsheet: one row per variant, identified by `sku_code`.
 * An empty cell means "no change". Informational export columns are accepted and ignored.
 */
export const BULK_UPDATE_COLUMNS = [
  'sku_code',
  'on_hand',
  'moq',
  'order_increment',
  'prices',
] as const;
/** Columns written by the export for reference only; ignored on upload. */
export const EXPORT_INFO_COLUMNS = [
  'product_id',
  'product_title',
  'product_status',
  'price_type',
  'unit',
  'variant',
  'active',
  'reserved',
  'unavailable',
  'available',
  'low_stock_threshold',
] as const;
export const BULK_UPDATE_MAX_ROWS = 500;
export const BULK_UPDATE_MAX_BYTES = 2 * 1024 * 1024;

export type BulkUpdateRow = {
  line: number;
  skuCode: string;
  onHand: number | null;
  moq: number | null;
  orderIncrement: number | null;
  /** Parsed tiers; `min_qty` null means "at the MOQ" (a single price without a quantity). */
  tiers: { min_qty: number | null; unit_price_fils: string }[] | null;
};
export type BulkRowError = { row: number; field: string; problem: string };

const MAX_QTY = 1_000_000_000;

function intCell(raw: string, min: number): number | null | 'bad' {
  const s = raw.trim();
  if (s === '') return null;
  const m = /^(\d{1,10})(?:\.0+)?$/.exec(s);
  if (!m) return 'bad';
  const n = Number(m[1]);
  return n < min || n > MAX_QTY ? 'bad' : n;
}

/**
 * Prices cell: `12.50` (one price at the MOQ) or tiers `10:12.50; 100:11.00` (minimum quantity,
 * then the AED unit price). Amounts become integer fils without floating point.
 */
export function parsePricesCell(raw: string): BulkUpdateRow['tiers'] | 'bad' {
  const s = raw.trim();
  if (s === '') return null;
  const parts = s
    .split(/[;|]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0 || parts.length > 20) return 'bad';
  const out: NonNullable<BulkUpdateRow['tiers']> = [];
  for (const p of parts) {
    const m = /^(?:(\d{1,10})\s*:\s*)?(.+)$/.exec(p);
    if (!m) return 'bad';
    const fils = aedToFils(m[2]!);
    if (fils === null || fils <= 0n) return 'bad';
    if (m[1] === undefined && parts.length > 1) return 'bad';
    out.push({
      min_qty: m[1] === undefined ? null : Number(m[1]),
      unit_price_fils: fils.toString(),
    });
  }
  return out;
}

/** Tiers in the export format (`10:12.50; 100:11.00`). */
export function formatPrices(tiers: { minQty: number; unitPriceFils: bigint }[]): string {
  return tiers.map((t) => `${t.minQty}:${filsToDecimal(t.unitPriceFils)}`).join('; ');
}

export function validateBulkRows(input: string[][]): {
  rows: BulkUpdateRow[];
  errors: BulkRowError[];
} {
  const errors: BulkRowError[] = [];
  const rows: BulkUpdateRow[] = [];
  const header = (input[0] ?? []).map((h) => h.trim().toLowerCase());
  const index = new Map(header.map((h, i) => [h, i]));
  if (!index.has('sku_code')) errors.push({ row: 1, field: 'sku_code', problem: 'missing_column' });
  const known = [...BULK_UPDATE_COLUMNS, ...EXPORT_INFO_COLUMNS] as readonly string[];
  for (const h of header)
    if (h && !known.includes(h)) errors.push({ row: 1, field: h, problem: 'unknown_column' });
  if (!BULK_UPDATE_COLUMNS.slice(1).some((c) => index.has(c)))
    errors.push({ row: 1, field: 'file', problem: 'no_update_columns' });
  if (errors.length) return { rows, errors };

  const blank = (r: string[]) => !r.some((c) => c.trim() !== '');
  const body = input.slice(1);
  const filled = body.filter((r) => !blank(r)).length;
  if (filled === 0) return { rows, errors: [{ row: 1, field: 'file', problem: 'empty' }] };
  if (filled > BULK_UPDATE_MAX_ROWS)
    return { rows, errors: [{ row: 1, field: 'file', problem: 'too_many_rows' }] };

  const seen = new Map<string, number>();
  body.forEach((r, i) => {
    const line = i + 2;
    if (blank(r)) return;
    const get = (c: (typeof BULK_UPDATE_COLUMNS)[number]) => {
      const at = index.get(c);
      return at === undefined ? '' : (r[at] ?? '').trim();
    };
    const before = errors.length;
    const bad = (field: string, problem: string) => errors.push({ row: line, field, problem });
    const skuCode = get('sku_code');
    if (!skuCode) bad('sku_code', 'required');
    else if (seen.has(skuCode)) bad('sku_code', 'duplicate');
    else seen.set(skuCode, line);
    const onHand = intCell(get('on_hand'), 0);
    if (onHand === 'bad') bad('on_hand', 'format');
    const moq = intCell(get('moq'), 1);
    if (moq === 'bad') bad('moq', 'format');
    const inc = intCell(get('order_increment'), 1);
    if (inc === 'bad') bad('order_increment', 'format');
    const tiers = parsePricesCell(get('prices'));
    if (tiers === 'bad') bad('prices', 'format');
    if (errors.length > before) return;
    rows.push({
      line,
      skuCode,
      onHand: onHand as number | null,
      moq: moq as number | null,
      orderIncrement: inc as number | null,
      tiers: tiers as BulkUpdateRow['tiers'],
    });
  });
  return { rows, errors };
}

export function rowChangesPricing(r: BulkUpdateRow): boolean {
  return r.moq !== null || r.orderIncrement !== null || r.tiers !== null;
}

/** Resolve a row's pricing against the variant's current values. */
export function resolvePricing(
  r: BulkUpdateRow,
  current: {
    moq: number;
    orderIncrement: number;
    tiers: { minQty: number; unitPriceFils: bigint }[];
  },
  priceType: PriceTypeValue,
) {
  const moq = r.moq ?? current.moq;
  const order_increment = r.orderIncrement ?? current.orderIncrement;
  let tiers: { min_qty: number; unit_price_fils: string }[];
  if (r.tiers)
    tiers = r.tiers.map((t) => ({ min_qty: t.min_qty ?? moq, unit_price_fils: t.unit_price_fils }));
  else if (priceType === 'QUOTE_ONLY') tiers = [];
  else {
    // MOQ changed without new prices: the first tier follows the new MOQ.
    tiers = current.tiers.map((t, i) => ({
      min_qty: i === 0 ? moq : t.minQty,
      unit_price_fils: t.unitPriceFils.toString(),
    }));
  }
  return { moq, order_increment, tiers };
}
