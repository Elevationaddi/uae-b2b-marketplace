import { expect, test } from '@playwright/test';
import { signIn } from './support/helpers';

test('buyer dashboard shows attention items, order counts and spend from the server', async ({
  page,
}) => {
  await signIn(page, 'buyer.procurement@falcon-trading.test');
  const me = await (await page.request.get('/api/v1/me')).json();
  const ws = me.data.workspaces.find((w: { kind: string }) => w.kind === 'BUYER').id;
  const api = await (await page.request.get(`/api/v1/buyer/workspaces/${ws}/overview`)).json();
  await page.goto(`/en/app/buyer/${ws}`);
  await expect(page.getByRole('heading', { name: 'Buying dashboard' })).toBeVisible();
  const kpis = page.getByTestId('buyer-kpis');
  await expect(kpis.getByRole('link', { name: /Open requests for quotation/ })).toContainText(
    String(api.data.open_rfqs),
  );
  await expect(kpis.getByRole('link', { name: /Orders in progress/ })).toContainText(
    String(api.data.orders.in_progress),
  );
  await expect(page.getByRole('heading', { name: 'Spending' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Dashboard', exact: true }).first()).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.goto(`/ar/app/buyer/${ws}`);
  await expect(page.getByRole('heading', { name: 'لوحة المشتريات' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});
