import { expect, test } from '@playwright/test';
import {
  adminContext,
  createAdmin,
  enrolAdmin,
  press,
  registerVerified,
  signIn,
  unique,
  uniqueEmail,
} from './support/helpers';

/**
 * Phase 9F (P0-07) against the real stack: the legal drafts are public and labelled as not
 * binding, registration requires accepting them and records the acceptance, and compliance can
 * write a draft. Approval is not exercised here because an approved version affects every user
 * (see apps/api/test/policies.serial.test.ts).
 */
test('legal drafts, registration acceptance and policy administration', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  // Public legal pages: drafts are labelled and open questions are shown.
  await page.goto('/en/legal');
  await expect(page.getByTestId('policy-index')).toContainText('Platform terms of use');
  await expect(page.getByTestId('policy-draft-notice')).toBeVisible();
  await press(page.getByRole('link', { name: 'Platform terms of use' }));
  // The newest draft is shown; integration tests may have added their own, so only the label is checked.
  await expect(page.getByTestId('policy-page')).toContainText('Platform terms of use');
  await expect(page.getByTestId('policy-draft-notice')).toContainText('not a binding agreement');
  await page.goto('/ar/legal/privacy');
  await expect(page.getByTestId('policy-draft-notice')).toBeVisible();

  // Registration cannot go ahead without accepting the policies.
  await page.goto('/en/register');
  await page.getByLabel('Full name').fill('Policy Tester');
  await page.getByLabel('Email').fill(uniqueEmail('policy'));
  await page.getByLabel('Password').fill('DevOnly-Passw0rd!');
  await press(page.getByRole('button', { name: 'Create account' }));
  await expect(page.getByText('Please confirm that you accept the policies')).toBeVisible();

  // A registered user sees what they accepted, recorded against the drafts.
  const email = uniqueEmail('policy-ok');
  await registerVerified(page, email, 'Policy Accepted');
  await signIn(page, email);
  await page.goto('/en/app/policies');
  const history = page.getByTestId('policy-history');
  await expect(history).toContainText('Platform terms of use');
  await expect(history).toContainText('Privacy policy');
  await expect(history).toContainText('Cookie policy');
  await expect(history).toContainText('Draft');
  await expect(page.getByText('Nothing is waiting for your acceptance.')).toBeVisible();

  // Compliance writes a draft; there is no approve button without the super-admin capability.
  const ctx = await adminContext(browser);
  const admin = await ctx.newPage();
  await enrolAdmin(admin, createAdmin('COMPLIANCE'));
  await admin.goto('/en/admin/policies');
  await expect(admin.getByTestId('admin-policies')).toContainText('Platform terms of use');
  await press(admin.getByRole('button', { name: 'New draft' }));
  const form = admin.getByTestId('policy-draft-form');
  await form.getByLabel('Policy').selectOption('COOKIES');
  const version = unique('e2e');
  await form.getByLabel('Version', { exact: true }).fill(version);
  await form.getByLabel('Title (English)').fill('Cookie policy (test revision)');
  await form.getByLabel('Title (Arabic)').fill('سياسة ملفات تعريف الارتباط');
  await form.getByLabel('Text (English)').fill('## Cookies\n\nTest revision text.');
  await form.getByLabel('Text (Arabic)').fill('نص تجريبي.');
  await press(form.getByRole('button', { name: 'Create draft' }));
  await expect(admin.getByText('Draft saved.')).toBeVisible();
  const row = admin.getByTestId(`policy-COOKIES-${version}`);
  await expect(row).toContainText('Draft');
  await expect(row.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await ctx.close();
});
