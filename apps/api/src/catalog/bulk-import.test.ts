import { crc32, deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  IMPORT_COLUMNS,
  aedToFils,
  importTemplateCsv,
  readImportFile,
  validateImportRows,
} from './bulk-import';
import { readXlsxRows } from './xlsx-reader';

/** Builds a minimal zip (deflated entries) the way spreadsheet tools write .xlsx files. */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text, 'utf8');
    const data = deflateRawSync(raw);
    const n = Buffer.from(name, 'utf8');
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(n.length, 26);
    locals.push(local, n, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(raw.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

function xlsx(sheetRows: string): Buffer {
  return zip({
    'xl/workbook.xml':
      '<workbook xmlns:r="r"><sheets><sheet name="Products" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
      '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml':
      '<sst><si><t>sku_code</t></si><si><t>title_en</t></si><si><t>category</t></si><si><t>price_aed</t></si>' +
      '<si><r><t>Tote </t></r><r><t>bag &amp; strap</t></r></si><si><t>كيس</t></si></sst>',
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${sheetRows}</sheetData></worksheet>`,
  });
}

describe('P1-09 bulk import parsing', () => {
  it('converts AED to fils without floating point, rounding spreadsheet artefacts', () => {
    expect(aedToFils('12.5')).toBe(1250n);
    expect(aedToFils('12.50')).toBe(1250n);
    expect(aedToFils('AED 7')).toBe(700n);
    expect(aedToFils('12.349999999999999')).toBe(1235n);
    expect(aedToFils('12.350000000001')).toBe(1235n);
    expect(aedToFils('12.345')).toBeNull();
    expect(aedToFils('1,200')).toBeNull();
    expect(aedToFils('-5')).toBeNull();
  });

  it('reads the first worksheet of an xlsx file: shared, inline, rich text and gaps', () => {
    const buf = xlsx(
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>' +
        '<row r="2"><c r="A2" t="inlineStr"><is><t>TOTE-1</t></is></c><c r="B2" t="s"><v>4</v></c><c r="C2" t="str"><v>boxes-cartons</v></c><c r="D2"><v>12.349999999999999</v></c></row>' +
        '<row r="3"/>' +
        '<row r="4"><c r="B4" t="s"><v>5</v></c></row>',
    );
    expect(readXlsxRows(buf, 10)).toEqual([
      ['sku_code', 'title_en', 'category', 'price_aed'],
      ['TOTE-1', 'Tote bag & strap', 'boxes-cartons', '12.349999999999999'],
      [],
      ['', 'كيس'],
    ]);
    const { rows, errors } = validateImportRows(readImportFile(buf) as string[][]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ skuCode: 'TOTE-1', priceFils: 1235n, moq: 1, unit: 'PIECE' });
    expect(errors).toEqual([
      { row: 4, field: 'sku_code', problem: 'format' },
      { row: 4, field: 'category', problem: 'required' },
    ]);
  });

  it('rejects files that are not readable spreadsheets', () => {
    expect(readImportFile(Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).toBe('unreadable');
    expect(readImportFile(Buffer.from('a\u0000b'))).toBe('unreadable');
  });

  it('the template validates and covers every column', () => {
    const cells = readImportFile(Buffer.from(importTemplateCsv(), 'utf8')) as string[][];
    expect(cells[0]).toEqual([...IMPORT_COLUMNS]);
    const { rows, errors } = validateImportRows(cells);
    expect(errors).toEqual([]);
    expect(rows.map((r) => [r.mode, r.priceFils, r.stock])).toEqual([
      ['READY_STOCK', 1250n, 500],
      ['MADE_TO_ORDER', null, 0],
    ]);
  });

  it('reports every row problem with its row number and field', () => {
    const csv = [
      'sku_code,title_en,category,price_aed,moq,order_increment,stock,mode,unit,lead_time_min_days,lead_time_max_days,country_of_origin',
      'A1,Good product,boxes-cartons,10,10,5,100,,carton,,,ae',
      'a1,Same code,boxes-cartons,10,,,,,,,,',
      '-bad,Hi,boxes-cartons,0,0,1,x,ROBOT,TONNE,9,3,UAE',
      'M2,Made to order,boxes-cartons,,,,5,MADE_TO_ORDER,,,,',
    ].join('\n');
    const { rows, errors } = validateImportRows(readImportFile(Buffer.from(csv)) as string[][]);
    expect(rows.map((r) => r.skuCode)).toEqual(['A1']);
    expect(rows[0]).toMatchObject({ unit: 'CARTON', country: 'AE', moq: 10, orderIncrement: 5 });
    const by = (row: number) =>
      errors.filter((e) => e.row === row).map((e) => `${e.field}:${e.problem}`);
    expect(by(3)).toEqual(['sku_code:duplicate_in_file']);
    expect(by(4)).toEqual(
      expect.arrayContaining([
        'sku_code:format',
        'title_en:min',
        'mode:invalid',
        'unit:invalid',
        'price_aed:format',
        'moq:invalid',
        'stock:invalid',
        'lead_time_max_days:before_min',
        'country_of_origin:country',
      ]),
    );
    expect(by(5)).toEqual(['stock:ready_stock_only']);
  });

  it('checks the header and the row limit', () => {
    expect(validateImportRows([['title_en', 'colour']]).errors).toEqual([
      { row: 1, field: 'sku_code', problem: 'missing_column' },
      { row: 1, field: 'category', problem: 'missing_column' },
      { row: 1, field: 'colour', problem: 'unknown_column' },
    ]);
    expect(validateImportRows([['sku_code', 'title_en', 'category']]).errors).toEqual([
      { row: 1, field: 'file', problem: 'empty' },
    ]);
    const many = [['sku_code', 'title_en', 'category']];
    for (let i = 0; i < 501; i++) many.push([`S${i}x`, 'Product name', 'boxes-cartons']);
    expect(validateImportRows(many).errors).toEqual([
      { row: 1, field: 'file', problem: 'too_many_rows' },
    ]);
  });
});
