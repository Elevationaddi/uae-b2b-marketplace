import { z } from 'zod';
import { uuid } from './common';

/** P1-09: supplier bulk product import (CSV or XLSX, first sheet). */
export const productImportFields = z.object({
  dry_run: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

export const productImportResult = z.object({
  dry_run: z.boolean(),
  valid: z.boolean(),
  rows: z.number().int(),
  errors: z.array(z.object({ row: z.number().int(), field: z.string(), problem: z.string() })),
  created: z.array(z.object({ id: uuid, sku_code: z.string(), title_en: z.string() })),
});

export type ProductImportResult = z.infer<typeof productImportResult>;
