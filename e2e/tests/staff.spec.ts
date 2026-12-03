import { expect, test } from '@playwright/test';
import { authenticator } from 'otplib';
import {
  adminContext,
  createAdmin,
  emailedLink,
  enrolAdmin,
  press,
  relative,
  uniqueEmail,
} from './support/helpers';

/**
 * TOTP codes are single-use (replay-blocked by value) and accepted for the previous, current and
 * next 30-second step. Returns a code not used before, waiting for the next step if needed.
 */
async function freshCode(secret: string, used: Set<string>): Promise<string> {
  for (;;) {
    for (const step of [1, 0, -1]) {
      const c = authenticator.clone({ epoch: Date.now() + step * 30_000 }).generate(secret);
      if (!used.has(c)) {
        used.add(c);
        return c;
      }
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

test('a super-admin invites staff, who sets a password and must enrol TOTP; then suspends them', async ({
  browser,
}) => {
  test.slow();
  const ctx = await adminContext(browser);
  const page = await ctx.newPage();
  const { secret } = await enrolAdmin(page, createAdmin('SUPER_ADMIN'));
  // Enrolment used a code from the current (or, if the step just changed, the previous) step.
  const used = new Set(
    [0, -1].map((s) => authenticator.clone({ epoch: Date.now() + s * 30_000 }).generate(secret)),
  );
  const invitee = uniqueEmail('staff-invitee');

  await page.goto('/en/admin/staff');
  await page.getByRole('button', { name: 'Invite staff member' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email', { exact: true }).fill(invitee);
  await dialog.getByLabel('Full name').fill('Invited Analyst');
  await dialog.getByLabel('Finance', { exact: true }).check();
  await dialog.getByLabel('Reason').fill('New finance analyst for the pilot');
  await dialog.getByLabel('Your authenticator code').fill(await freshCode(secret, used));
  await press(dialog.getByRole('button', { name: 'Invite staff member' }));
  await expect(page.getByText('Invitation sent.')).toBeVisible();
  const row = page.getByTestId('staff-table').getByRole('row').filter({ hasText: invitee });
  await expect(row.getByText('Invitation pending')).toBeVisible();

  const guestCtx = await adminContext(browser);
  const guest = await guestCtx.newPage();
  await guest.goto(relative(await emailedLink(invitee, 'en/admin/accept-invitation', 60_000)));
  await guest.getByLabel('New password').fill('Copper-kettle-sings-42');
  await press(guest.getByRole('button', { name: 'Set password' }));
  await guest.getByRole('link', { name: 'Go to admin sign-in' }).click();
  await guest.getByLabel('Email').fill(invitee);
  await guest.getByLabel('Password').fill('Copper-kettle-sings-42');
  await guest.getByRole('button', { name: 'Sign in' }).click();
  await expect(guest).toHaveURL(/\/en\/admin\/mfa\?step=enroll/);
  await guestCtx.close();

  await page.reload();
  await expect(row.getByText('Invitation pending')).toHaveCount(0);
  await row.getByRole('button', { name: 'Suspend' }).click();
  await dialog.getByLabel('Reason').fill('Pilot role cancelled');
  await dialog.getByLabel('Your authenticator code').fill(await freshCode(secret, used));
  await press(dialog.getByRole('button', { name: 'Suspend' }));
  await expect(page.getByText('Account suspended and signed out everywhere.')).toBeVisible();
  await expect(row.getByRole('button', { name: 'Reactivate' })).toBeVisible();

  // Own security page: recovery-code count and regeneration live there.
  await page.goto('/en/admin/security');
  await expect(page.getByText(/Recovery codes remaining: 10/)).toBeVisible();
  await ctx.close();
});

test('lost authenticator: one super-admin requests a reset, a second approves it', async ({
  browser,
}) => {
  test.slow();
  const target = createAdmin('FINANCE');
  const targetCtx = await adminContext(browser);
  await enrolAdmin(await targetCtx.newPage(), target);
  await targetCtx.close();

  // First super-admin: request the reset (identity confirmed outside the platform).
  const aCtx = await adminContext(browser);
  const a = await aCtx.newPage();
  await enrolAdmin(a, createAdmin('SUPER_ADMIN'));
  await a.goto('/en/admin/staff');
  const row = a.getByTestId('staff-table').getByRole('row').filter({ hasText: target });
  await row.getByRole('button', { name: 'Reset authenticator' }).click();
  const dialog = a.getByRole('dialog');
  await dialog.getByLabel('Reason').fill('Phone lost; identity confirmed by video call');
  await press(dialog.getByRole('button', { name: 'Reset authenticator' }));
  await expect(a.getByText('Reset requested. Another super-admin must approve it.')).toBeVisible();
  await expect(row.getByText('Reset pending')).toBeVisible();
  // The requester cannot approve their own request.
  const pending = a.getByTestId('mfa-resets').getByRole('row').filter({ hasText: target });
  await expect(pending.getByText('Your request: another super-admin must decide.')).toBeVisible();
  await aCtx.close();

  // Second super-admin approves with a fresh authenticator code.
  const bCtx = await adminContext(browser);
  const b = await bCtx.newPage();
  const { secret } = await enrolAdmin(b, createAdmin('SUPER_ADMIN'));
  const used = new Set(
    [0, -1].map((s) => authenticator.clone({ epoch: Date.now() + s * 30_000 }).generate(secret)),
  );
  await b.goto('/en/admin/staff');
  const toApprove = b.getByTestId('mfa-resets').getByRole('row').filter({ hasText: target });
  await toApprove.getByRole('button', { name: 'Approve' }).click();
  const approve = b.getByRole('dialog');
  await approve.getByLabel('Reason').fill('Second check of the identity confirmation');
  await approve.getByLabel('Your authenticator code').fill(await freshCode(secret, used));
  await press(approve.getByRole('button', { name: 'Approve' }));
  await expect(
    b.getByText('Reset approved. The staff member must set up a new authenticator.'),
  ).toBeVisible();
  await bCtx.close();

  // The staff member keeps their password but must enrol a new authenticator.
  const again = await adminContext(browser);
  await enrolAdmin(await again.newPage(), target);
  await again.close();
});
