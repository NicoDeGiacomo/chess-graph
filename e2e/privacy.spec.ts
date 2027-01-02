import { test, expect, type Page } from '@playwright/test';

async function expectPrivacyPage(page: Page) {
  await expect(page.getByRole('heading', { name: 'Privacy', exact: true, level: 1 })).toBeVisible();
  await expect(page).toHaveURL('/privacy');
  await expect(page).toHaveTitle('Privacy — Chess Graph');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://www.chessgraph.net/privacy');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /Vercel \(hosting and analytics\) and Sentry/);
}

/** Opens the example repertoire from the list and returns its ID. */
async function openInitialGraph(page: Page) {
  await page.locator('[data-testid="graph-card"]').filter({ hasText: 'My Initial Graph' }).click();
  await expect(page).toHaveURL(/\/repertoire\/[0-9a-f-]{36}$/);
  return page.url().split('/').pop()!;
}

test('privacy page loads directly', async ({ page }) => {
  await page.goto('/privacy');
  await expectPrivacyPage(page);
});

for (const from of ['/', '/features']) {
  test(`footer Privacy link on ${from} navigates to /privacy`, async ({ page }) => {
    await page.goto(from);
    await page.locator('footer').getByRole('link', { name: 'Privacy' }).click();
    await expectPrivacyPage(page);
  });
}

test('has a section for each place data goes', async ({ page }) => {
  await page.goto('/privacy');
  for (const name of ['On your device', 'Vercel hosting', 'Shared links', 'Vercel Analytics', 'Sentry', 'Chess.com and Lichess buttons', 'Contact']) {
    await expect(page.getByRole('heading', { name, exact: true, level: 2 })).toBeVisible();
  }
});

test('says that Vercel, as the host, receives the IP address and the repertoire ID', async ({ page }) => {
  await page.goto('/privacy');
  const hosting = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'Vercel hosting', exact: true }),
  });
  await expect(hosting).toContainText('Your IP address');
  await expect(hosting).toContainText('Vercel records that ID');
  await expect(hosting.locator('a[href="https://vercel.com/legal/dpa"]')).toBeVisible();
});

test('links to the Vercel Analytics privacy policy and to GitHub issues', async ({ page }) => {
  await page.goto('/privacy');
  const main = page.locator('main');
  await expect(main.locator('a[href="https://vercel.com/docs/analytics/privacy-policy"]')).toBeVisible();
  await expect(main.locator('a[href="https://github.com/NicoDeGiacomo/chess-graph/issues"]')).toBeVisible();
});

test('shows when it was last updated', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByText(/Last updated: [A-Z][a-z]+ \d{1,2}, \d{4}/)).toBeVisible();
});

test('the host gets the repertoire ID on a reload, but not when it is opened from the list', async ({ page }) => {
  await page.goto('/repertoires');
  const requestedUrls: string[] = [];
  page.on('request', (request) => requestedUrls.push(request.url()));

  const id = await openInitialGraph(page);
  await page.waitForLoadState('networkidle');
  expect(requestedUrls.filter((url) => url.includes(id))).toEqual([]);

  await page.reload();
  expect(requestedUrls.filter((url) => url.includes(id))).toEqual([page.url()]);
});

// Stands in for Vercel's script: applies beforeSend, then posts the page view to our own origin
const FAKE_ANALYTICS_SCRIPT = `
  let beforeSend = (event) => event;
  window.va = (name, arg) => { if (name === 'beforeSend') beforeSend = arg; };
  (window.vaq || []).forEach((args) => window.va(...args));
  const { url } = beforeSend({ type: 'pageview', url: location.href });
  fetch('/_vercel/insights/view', { method: 'POST', body: JSON.stringify({ url }) });
`;

test('page views do not carry the repertoire ID', async ({ page }) => {
  await page.goto('/repertoires');
  const id = await openInitialGraph(page);

  await page.route('https://va.vercel-scripts.com/**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_ANALYTICS_SCRIPT }),
  );
  await page.route('**/_vercel/insights/view', (route) => route.fulfill({ body: 'OK' }));
  const [pageView] = await Promise.all([
    page.waitForRequest('**/_vercel/insights/view'),
    page.reload(),
  ]);

  expect(new URL(pageView.postDataJSON().url).pathname).toBe('/repertoire/[id]');
  expect(JSON.stringify(await pageView.allHeaders())).not.toContain(id);
});
