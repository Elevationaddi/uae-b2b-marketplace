import type { Page } from '@playwright/test';
import { ADMIN, WEB } from './helpers';

/**
 * Calls the API with the page's own session, the way the web app does (Origin plus the
 * double-submit CSRF token). Used to set up state quickly so a browser test can focus on the
 * screen under test; the screen itself is still driven through the UI.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function api<T = any>(
  page: Page,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const admin = path.startsWith('/admin');
  const base = admin ? ADMIN : WEB;
  const cookies = await page.context().cookies(base);
  const csrf = cookies.find((c) => /csrf$/.test(c.name))?.value ?? '';
  const res = await page.request.fetch(`${base}/api/v1${path}`, {
    method,
    data: body,
    headers: { origin: new URL(base).origin, 'x-csrf-token': csrf, ...headers },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok()) throw new Error(`${method} ${path} -> ${res.status()} ${JSON.stringify(json)}`);
  return json?.data as T;
}

export async function workspaceId(page: Page, kind: 'BUYER' | 'SELLER'): Promise<string> {
  const me = await api<{ workspaces: { id: string; kind: string }[] }>(page, 'GET', '/me');
  return me.workspaces.find((w) => w.kind === kind)!.id;
}

export async function categoryId(page: Page, name: string): Promise<string> {
  type Node = { id: string; name_en?: string; name?: string; children?: Node[] };
  const tree = await api<Node[]>(page, 'GET', '/marketplace/categories');
  const all = tree.flatMap((n) => [n, ...(n.children ?? [])]);
  const hit = all.find((n) => (n.name_en ?? n.name) === name);
  if (!hit) throw new Error(`category ${name} not found`);
  return hit.id;
}

export const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
export const dateIn = (d: number) => inDays(d).slice(0, 10);

export async function storefrontId(page: Page, name: string): Promise<string> {
  const { items } = await api<{ items: { id: string }[] }>(
    page,
    'GET',
    `/marketplace/suppliers?q=${encodeURIComponent(name)}`,
  );
  const hit = items.find((s) => JSON.stringify(s).includes(name));
  if (!hit) throw new Error(`supplier ${name} not found`);
  return hit.id;
}

/** Buyer creates and publishes a request inviting one supplier storefront. */
export async function publishedRfq(
  page: Page,
  ws: string,
  o: { title: string; storefrontId: string; categoryId: string; extra?: Record<string, unknown> },
) {
  const d = await api<{ id: string; version: number }>(
    page,
    'POST',
    `/buyer/workspaces/${ws}/rfqs`,
    {
      title: o.title,
      category_id: o.categoryId,
      specs: 'Double-wall cartons 40x30x30 cm, two-colour print.',
      quantity: 1000,
      unit: 'CARTON',
      target_date: dateIn(30),
      emirate: 'DUBAI',
      deadline: inDays(3),
      visibility: 'INVITE',
      invitee_storefront_ids: [o.storefrontId],
      ...o.extra,
    },
  );
  return api<{ id: string }>(page, 'POST', `/buyer/workspaces/${ws}/rfqs/${d.id}/publish`, {
    expected_version: d.version,
  });
}

/** Supplier drafts and submits a quote on a request. */
export async function submittedQuote(
  page: Page,
  ws: string,
  rfqId: string,
  extra: Record<string, unknown> = {},
) {
  const d = await api<{ quotes: { id: string; version: number }[] }>(
    page,
    'POST',
    `/seller/workspaces/${ws}/rfqs/${rfqId}/quote`,
    {
      quantity: 1000,
      unit: 'CARTON',
      unit_price_fils: '300',
      shipping_fils: '20000',
      tax_code: 'STANDARD',
      specs: 'As specified, FSC board.',
      lead_days: 10,
      delivery_date: dateIn(20),
      valid_until: inDays(7),
      ...extra,
    },
  );
  const q = d.quotes[0]!;
  await api(page, 'POST', `/seller/workspaces/${ws}/quotes/${q.id}/submit`, {
    expected_version: q.version,
  });
  return q.id;
}
