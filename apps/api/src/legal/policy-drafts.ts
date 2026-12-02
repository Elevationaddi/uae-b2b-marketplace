/**
 * Phase 9F: load the policy drafts in docs/legal/drafts into the database as DRAFT versions.
 * A draft that already exists is refreshed only while it is still a draft; approved or retired
 * versions are never touched (their text is frozen by a database trigger as well).
 */
import { POLICY_KINDS, type PolicyKind } from '@app/contracts';
import type { PrismaClient } from '@app/db';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const DRAFTS_DIR = resolve(__dirname, '../../../../docs/legal/drafts');

export type PolicyDraftFile = {
  file: string;
  kind: PolicyKind;
  version: string;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
};

/** The Arabic text follows a qualified legal translation of the approved English text. */
function arabicPlaceholder(titleAr: string) {
  return [
    `> **مسودة بانتظار المراجعة القانونية في الإمارات.** لم تُعدّ الترجمة العربية لـ"${titleAr}" بعد.`,
    '',
    'ستُترجم هذه السياسة ترجمة قانونية معتمدة بعد مراجعة النص الإنجليزي واعتماده من المستشار القانوني. يُرجى الرجوع إلى النسخة الإنجليزية للاطلاع على المسودة الحالية، علماً بأنها ليست نهائية وليست اتفاقية ملزمة.',
  ].join('\n');
}

export function parsePolicyDraft(file: string, text: string): PolicyDraftFile {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text.replace(/\r\n/g, '\n'));
  if (!m) throw new Error(`${file}: missing front matter`);
  const meta = Object.fromEntries(
    (m[1] ?? '').split('\n').map((l) => {
      const i = l.indexOf(':');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
  );
  const kind = meta.kind as PolicyKind;
  if (!(POLICY_KINDS as readonly string[]).includes(kind)) throw new Error(`${file}: bad kind`);
  if (!meta.version || !meta.title_en || !meta.title_ar) throw new Error(`${file}: incomplete`);
  // The title is stored separately, so a leading "# Title" line is dropped from the body.
  const bodyEn = (m[2] ?? '').replace(/^\s*#\s+[^\n]*\n/, '').trim();
  return {
    file,
    kind,
    version: meta.version,
    titleEn: meta.title_en,
    titleAr: meta.title_ar,
    bodyEn,
    bodyAr: arabicPlaceholder(meta.title_ar),
  };
}

export function readPolicyDrafts(dir = DRAFTS_DIR): PolicyDraftFile[] {
  return readdirSync(dir)
    .filter((f) => /^\d\d-.*\.md$/.test(f))
    .sort()
    .map((f) => parsePolicyDraft(f, readFileSync(join(dir, f), 'utf8')));
}

export async function importPolicyDrafts(prisma: PrismaClient, dir = DRAFTS_DIR) {
  const out = { created: 0, updated: 0, skipped: 0 };
  for (const d of readPolicyDrafts(dir)) {
    const existing = await prisma.policyVersion.findUnique({
      where: { kind_version: { kind: d.kind, version: d.version } },
    });
    const text = {
      titleEn: d.titleEn,
      titleAr: d.titleAr,
      bodyEn: d.bodyEn,
      bodyAr: d.bodyAr,
      changeSummary: 'Initial draft prepared for UAE legal review.',
    };
    if (!existing) {
      await prisma.policyVersion.create({
        data: { kind: d.kind, version: d.version, state: 'DRAFT', material: true, ...text },
      });
      out.created++;
    } else if (existing.state === 'DRAFT') {
      await prisma.policyVersion.update({ where: { id: existing.id }, data: text });
      out.updated++;
    } else out.skipped++;
  }
  return out;
}
