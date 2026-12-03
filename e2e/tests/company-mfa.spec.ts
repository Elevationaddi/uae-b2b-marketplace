import { expect, test, type Page } from '@playwright/test';
import { api } from './support/api';
import {
  emailedLink,
  enrolCompanyMfa,
  PASSWORD,
  press,
  registerVerified,
  signIn,
  unique,
  uniqueEmail,
} from './support/helpers';
import { reserveCode } from './support/mfa';

/** Phase 9K (founder decision Q8): company-user two-step sign-in. */

function companyBody(kinds: ('BUYER' | 'SELLER')[]) {
  const name = unique('MFA Co');
  return {
    name,
    body: {
      legal_name: `${name} LLC (Fictional)`,
      display_name: name,
      licence_number: unique('MFA-LIC').toUpperCase(),
      licence_issuer: 'Fictional Economic Department',
      licence_expiry: '2030-12-31',
      activity: 'General trading',
      emirate: 'DUBAI',
      trn: '',
      contact_email: 'contact@e2e.test',
      contact_phone: '+971501234567',
      kinds,
    },
  };
}

async function passwordStep(page: Page, email: string) {
  await page.goto('/en/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/en\/login/);
}

test('a new owner must set up two-step sign-in; later sign-ins need a code or a recovery code', async ({
  page,
}) => {
  test.slow();
  const email = uniqueEmail('mfa-owner');
  await registerVerified(page, email, 'MFA Owner');
  await signIn(page, email);
  const { name, body } = companyBody(['BUYER']);
  await api(page, 'POST', '/companies', body);

  // Held at enrolment: no company navigation, nothing else loads.
  await page.goto('/en/app/settings');
  await expect(page.getByRole('heading', { name: 'Set up two-step sign-in' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Team' })).toHaveCount(0);
  const { secret, recovery } = await enrolCompanyMfa(page);
  expect(recovery).toHaveLength(10);
  await expect(page.getByTestId('mfa-status')).toHaveText('On');
  await expect(page.getByText('Required for your role (owner or finance).')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn off' })).toHaveCount(0);

  // Next sign-in: the code step; a wrong code is refused.
  await signOut(page);
  await passwordStep(page, email);
  await expect(page.getByRole('heading', { name: 'Enter your sign-in code' })).toBeVisible();
  await page.getByLabel('6-digit code').fill('000000');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByText('That code is not valid. Codes can only be used once.'),
  ).toBeVisible();
  await page.getByLabel('6-digit code').fill(await reserveCode(secret));
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Enter your sign-in code' })).toHaveCount(0);
  await page.goto('/en/app');
  await expect(page.getByText(name).first()).toBeVisible();

  // A recovery code works once.
  const useRecovery = async () => {
    await passwordStep(page, email);
    await page.getByRole('button', { name: 'Use a recovery code instead' }).click();
    await page.getByLabel('Recovery code').fill(recovery[0]!);
    await page.getByRole('button', { name: 'Continue' }).click();
  };
  await signOut(page);
  await useRecovery();
  await expect(page.getByRole('heading', { name: 'Enter your sign-in code' })).toHaveCount(0);
  await signOut(page);
  await useRecovery();
  await expect(
    page.getByText('That code is not valid. Codes can only be used once.'),
  ).toBeVisible();
});

test('an optional member turns it on; the owner resets it after a lost phone and the member is signed out', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'one run is enough: several accounts and emails');
  test.slow();
  // Owner with a fresh company (two-step sign-in set up at once).
  const ownerEmail = uniqueEmail('mfa-own');
  await registerVerified(page, ownerEmail, 'Reset Owner');
  await signIn(page, ownerEmail);
  const company = await api<{ workspaces: { id: string }[] }>(
    page,
    'POST',
    '/companies',
    companyBody(['SELLER']).body,
  );
  const ws = company.workspaces[0]!.id;
  await page.goto('/en/app');
  await enrolCompanyMfa(page);

  // Member: invited as Warehouse (optional), registers and accepts.
  const memberEmail = uniqueEmail('mfa-member');
  await api(page, 'POST', `/workspaces/${ws}/invitations`, {
    email: memberEmail,
    role: 'WAREHOUSE',
  });
  const ctx = await browser.newContext();
  const member = await ctx.newPage();
  const inviteLink = await emailedLink(memberEmail, 'en/invitations/accept');
  await registerVerified(member, memberEmail, 'Phone Loser');
  await signIn(member, memberEmail);
  const token = decodeURIComponent(inviteLink.split('#token=')[1]!);
  await api(member, 'POST', '/invitations/accept', { token });

  // The member turns two-step sign-in on in Settings (optional for Warehouse).
  await member.goto('/en/app/settings');
  await expect(
    member.getByText('Optional for your role. We recommend turning it on.'),
  ).toBeVisible();
  await press(member.getByRole('button', { name: 'Turn on two-step sign-in' }));
  const secret = (await member.getByTestId('mfa-secret').textContent())!.trim();
  await member.getByLabel('6-digit code').fill(await reserveCode(secret));
  await member.getByRole('button', { name: 'Turn on two-step sign-in' }).last().click();
  await expect(member.getByTestId('recovery-codes').locator('li')).toHaveCount(10);
  await member.getByRole('button', { name: 'I have saved these codes' }).click();
  await expect(member.getByTestId('mfa-status')).toHaveText('On');

  // The owner resets it from the team page.
  await page.goto(`/en/app/team/${ws}`);
  const row = page.getByRole('row').filter({ hasText: memberEmail });
  await expect(row).toContainText('On');
  await press(row.getByRole('button', { name: 'Reset two-step sign-in' }));
  const dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Why (for example: lost phone, confirmed by call)')
    .fill('Lost phone, confirmed by call');
  await dialog.getByRole('button', { name: 'Reset two-step sign-in' }).click();
  await expect(page.getByText('Reset done.', { exact: false })).toBeVisible();
  await expect(row).toContainText('Off');

  // The member's session was ended.
  await member.goto('/en/app/settings');
  await expect(member).toHaveURL(/\/en\/login/);
  await ctx.close();
});
