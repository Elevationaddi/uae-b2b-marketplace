import { describe, expect, it } from 'vitest';
import { formatPrices, parsePricesCell, resolvePricing, validateBulkRows } from './bulk-update';

describe('bulk stock and price update parsing', () => {
  it('parses a single price and tiers into integer fils', () => {
    expect(parsePricesCell('12.50')).toEqual([{ min_qty: null, unit_price_fils: '1250' }]);
    expect(parsePricesCell('10:12.50; 100:11')).toEqual([
      { min_qty: 10, unit_price_fils: '1250' },
      { min_qty: 100, unit_price_fils: '1100' },
    ]);
    expect(parsePricesCell('')).toBeNull();
    for (const bad of ['abc', '10:0', '12.345', '12.50; 100:11', '10:-1'])
      expect(parsePricesCell(bad)).toBe('bad');
  });

  it('round-trips the export format', () => {
    const s = formatPrices([
      { minQty: 10, unitPriceFils: 1250n },
      { minQty: 100, unitPriceFils: 1100n },
    ]);
    expect(s).toBe('10:12.50; 100:11.00');
    expect(parsePricesCell(s)).toEqual([
      { min_qty: 10, unit_price_fils: '1250' },
      { min_qty: 100, unit_price_fils: '1100' },
    ]);
  });

  it('accepts export columns, refuses unknown ones and reports row errors', () => {
    const ok = validateBulkRows([
      ['sku_code', 'on_hand', 'prices', 'product_title', 'available'],
      ['A-1', '50', '', 'Carton', '40'],
      ['', '', '', '', ''],
      ['A-2', '', '9.00', 'Label', '0'],
    ]);
    expect(ok.errors).toEqual([]);
    expect(ok.rows.map((r) => [r.line, r.skuCode, r.onHand, r.tiers?.length ?? null])).toEqual([
      [2, 'A-1', 50, null],
      [4, 'A-2', null, 1],
    ]);
    expect(
      validateBulkRows([
        ['sku_code', 'colour'],
        ['A', 'x'],
      ]).errors,
    ).toContainEqual({
      row: 1,
      field: 'colour',
      problem: 'unknown_column',
    });
    expect(
      validateBulkRows([
        ['sku_code', 'product_title'],
        ['A', 'x'],
      ]).errors,
    ).toContainEqual({
      row: 1,
      field: 'file',
      problem: 'no_update_columns',
    });
    const bad = validateBulkRows([
      ['sku_code', 'on_hand', 'moq'],
      ['A', '-1', '0'],
      ['A', '5', ''],
      ['B', '5', ''],
      ['B', '6', ''],
    ]);
    expect(bad.errors).toEqual([
      { row: 2, field: 'on_hand', problem: 'format' },
      { row: 2, field: 'moq', problem: 'format' },
      { row: 3, field: 'sku_code', problem: 'duplicate' },
      { row: 5, field: 'sku_code', problem: 'duplicate' },
    ]);
  });

  it('keeps current values for empty cells and moves the first tier with a new MOQ', () => {
    const cur = { moq: 10, orderIncrement: 5, tiers: [{ minQty: 10, unitPriceFils: 1000n }] };
    const row = { line: 2, skuCode: 'A', onHand: null, orderIncrement: null, tiers: null };
    expect(resolvePricing({ ...row, moq: 20 }, cur, 'FIXED')).toEqual({
      moq: 20,
      order_increment: 5,
      tiers: [{ min_qty: 20, unit_price_fils: '1000' }],
    });
    expect(
      resolvePricing(
        { ...row, moq: null, tiers: [{ min_qty: null, unit_price_fils: '900' }] },
        cur,
        'FIXED',
      ).tiers,
    ).toEqual([{ min_qty: 10, unit_price_fils: '900' }]);
  });
});
