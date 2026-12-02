import { POLICY_KINDS } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import { parsePolicyDraft, readPolicyDrafts } from './policy-drafts';

describe('Phase 9F legal policy drafts', () => {
  const drafts = readPolicyDrafts();

  it('has one draft for each of the 12 policies', () => {
    expect(drafts.map((d) => d.kind).sort()).toEqual([...POLICY_KINDS].sort());
  });

  it('marks every draft as pending UAE legal review and leaves legal questions open', () => {
    for (const d of drafts) {
      expect(d.bodyEn, d.file).toContain('DRAFT PENDING UAE LEGAL REVIEW');
      expect(d.bodyEn, d.file).toContain('OPEN LEGAL QUESTION');
      expect(d.bodyEn, d.file).not.toMatch(/^#\s/);
      expect(d.bodyAr, d.file).toContain('مسودة بانتظار المراجعة القانونية');
      expect(d.version).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/);
      expect(d.bodyEn.length).toBeLessThan(200_000);
    }
  });

  it('refuses a file without front matter or with an unknown kind', () => {
    expect(() => parsePolicyDraft('x.md', '# Title')).toThrow(/front matter/);
    expect(() =>
      parsePolicyDraft('x.md', '---\nkind: NOPE\nversion: 1\ntitle_en: a\ntitle_ar: b\n---\nx'),
    ).toThrow(/bad kind/);
  });
});
