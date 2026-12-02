import { Inject, Injectable } from '@nestjs/common';
import type {
  sandboxSettlementRunRequest,
  SettlementReportDetail,
  SettlementReportItem,
  settlementReportListQuery,
  settlementReportUploadFields,
  SettlementReportValidation,
} from '@app/contracts';
import type { AppEnv } from '@app/config';
import {
  importSettlementReport,
  parseSettlementCsv,
  sandboxSettlementLines,
  toIsoDate,
  type Prisma,
  type PrismaClient,
  type User,
} from '@app/db';
import type { z } from 'zod';
import { assertUuid, decodeOffset, encodeOffset } from '../catalog/access';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { APP_ENV, PRISMA } from '../infra/tokens';

const PAGE = 20;
const MAX_BYTES = 2 * 1024 * 1024;

type ReportRow = Prisma.SettlementReportGetPayload<{
  include: { importedBy: { select: { fullName: true } } };
}>;

/**
 * Phase 9C: provider settlement reports. Finance uploads the provider's daily report in the
 * platform's normalised CSV format (or, in sandbox mode, the sandbox provider's report is built
 * daily by the worker); it is matched against the platform's records and differences open
 * reconciliation cases. The file itself is parsed in memory and not stored; its rows are.
 */
@Injectable()
export class SettlementReportService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async list(q: z.infer<typeof settlementReportListQuery>) {
    const offset = decodeOffset(q.cursor);
    const rows = await this.prisma.settlementReport.findMany({
      include: { importedBy: { select: { fullName: true } } },
      orderBy: [{ reportDate: 'desc' }, { provider: 'asc' }],
      skip: offset,
      take: PAGE + 1,
    });
    return {
      items: rows.slice(0, PAGE).map((r) => this.map(r)),
      next: rows.length > PAGE ? encodeOffset(offset + PAGE) : null,
    };
  }

  private map(r: ReportRow): SettlementReportItem {
    return {
      id: r.id,
      provider: r.provider,
      report_date: toIsoDate(r.reportDate),
      source: r.source,
      file_name: r.fileName,
      imported_by: r.importedBy?.fullName ?? null,
      line_count: r.lineCount,
      matched_count: r.matchedCount,
      difference_count: r.differenceCount,
      cases_opened: r.casesOpened,
      gross_in_fils: r.grossInFils.toString(),
      gross_out_fils: r.grossOutFils.toString(),
      fees_fils: r.feesFils.toString(),
      created_at: r.createdAt.toISOString(),
    };
  }

  async detail(id: string): Promise<SettlementReportDetail> {
    assertUuid(id);
    const r = await this.prisma.settlementReport.findUnique({
      where: { id },
      include: { importedBy: { select: { fullName: true } } },
    });
    if (!r) throw new ApiError('NOT_FOUND', 'common.not_found');
    const lines = await this.prisma.settlementReportLine.findMany({
      where: { reportId: id },
      orderBy: [{ lineNo: { sort: 'asc', nulls: 'last' } }, { providerRef: 'asc' }],
    });
    return {
      ...this.map(r),
      lines: lines.map((l) => ({
        line_no: l.lineNo,
        type: l.type,
        provider_ref: l.providerRef,
        amount_fils: l.amountFils.toString(),
        fee_fils: l.feeFils.toString(),
        platform_fils: l.platformFils?.toString() ?? null,
        occurred_at: l.occurredAt?.toISOString() ?? null,
        status: l.status,
        resource_type: l.resourceType,
        resource_id: l.resourceId,
        case_id: l.caseId,
      })),
    };
  }

  private reportDate(iso: string) {
    const d = new Date(`${iso}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime()) || toIsoDate(d) !== iso)
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', {
        report_date: 'format',
      });
    return d;
  }

  private async importOrThrow(input: Parameters<typeof importSettlementReport>[1]) {
    const r = await importSettlementReport(this.prisma, input);
    if (!r.ok)
      throw new ApiError(
        r.error === 'settlement_report.exists' ? 'CONFLICT' : 'VALIDATION_FAILED',
        r.error,
        r.error === 'settlement_report.future_date' ? { report_date: 'future' } : undefined,
      );
    return this.detail(r.reportId);
  }

  /** Validate (dry run) or import an uploaded report. */
  async upload(
    admin: User,
    fields: z.infer<typeof settlementReportUploadFields>,
    file: Express.Multer.File | undefined,
    _meta: RequestMeta,
  ): Promise<SettlementReportDetail | SettlementReportValidation> {
    if (!file)
      throw new ApiError('VALIDATION_FAILED', 'upload.file_required', { file: 'required' });
    if (file.size > MAX_BYTES)
      throw new ApiError('VALIDATION_FAILED', 'upload.too_large', { file: 'max' });
    const name = file.originalname.toLowerCase();
    if (!name.endsWith('.csv') || file.buffer.includes(0))
      throw new ApiError('VALIDATION_FAILED', 'settlement_report.not_csv', { file: 'type' });
    const reportDate = this.reportDate(fields.report_date);
    const parsed = parseSettlementCsv(file.buffer.toString('utf8'));
    if (fields.dry_run === 'true')
      return {
        valid: parsed.errors.length === 0,
        rows: parsed.lines.length,
        errors: parsed.errors.slice(0, 200),
      };
    if (parsed.errors.length)
      throw new ApiError('VALIDATION_FAILED', 'settlement_report.invalid_rows', {
        file: 'invalid_rows',
      });
    return this.importOrThrow({
      provider: fields.provider,
      reportDate,
      source: 'UPLOAD',
      fileName: file.originalname.slice(0, 200),
      importedById: admin.id,
      lines: parsed.lines,
    });
  }

  /** Sandbox only: build and import the sandbox provider's report for a past date now. */
  async sandboxRun(admin: User, b: z.infer<typeof sandboxSettlementRunRequest>) {
    if (this.env.PAYMENT_MODE !== 'mock') throw new ApiError('NOT_FOUND', 'common.not_found');
    const reportDate = this.reportDate(b.report_date);
    return this.importOrThrow({
      provider: 'sandbox',
      reportDate,
      source: 'SANDBOX',
      importedById: admin.id,
      lines: await sandboxSettlementLines(this.prisma, reportDate),
    });
  }
}
