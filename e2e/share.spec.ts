import { readFile } from 'node:fs/promises';
import { test, expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import type { Repertoire, RepertoireNode } from '../src/types/index.ts';

// The dev server keeps shared graphs in memory (server/viteDevApi.ts), so these tests need no Vercel account.

const NAME = 'Shared Philidor';
const ROOT_COMMENT = 'Example 1.e4 repertoire for White.';
const LINK = /^http:\/\/localhost:5173\/g\/[A-Za-z0-9]{12}$/;

const graphNodes = (page: Page) => page.locator('[data-testid^="rf__node-"]');
const shareDialog = (page: Page) => page.getByRole('dialog', { name: 'Share' });

async function resetDatabase(page: Page) {
  await page.goto('/repertoires');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('chess-graph');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  }));
  await page.reload();
  await expect(page.getByText('My Graphs')).toBeVisible();
}

/** Opens the example graph under a name no other graph has, so a visitor's own example differs from it. */
async function openExampleAs(page: Page, name: string) {
  await page.getByTestId('graph-card').filter({ hasText: '1.e4 Repertoire' }).click();
  await expect(graphNodes(page).first()).toBeAttached();
  // Phones have Rename in the menu
  const inBar = page.getByRole('button', { name: 'Rename', exact: true });
  if (await inBar.isVisible()) {
    await inBar.click();
  } else {
    await page.getByRole('button', { name: 'Graph actions' }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
  }
  await page.getByLabel('Graph name').fill(name);
  await page.keyboard.press('Enter');
  await expect(page.locator('header').getByText(name)).toBeVisible();
}

/** Makes a link in the Share dialog, which stays open, and returns it. */
async function createLink(page: Page, { includeComments = true } = {}) {
  if (!(await shareDialog(page).isVisible())) {
    await page.getByRole('button', { name: 'Share', exact: true }).click();
  }
  const dialog = shareDialog(page);
  const field = dialog.getByLabel('Link', { exact: true });
  // The field shows the link made last, until the new one replaces it
  const previous = (await field.count()) > 0 ? await field.inputValue() : null;
  await dialog.getByLabel('Include comments').setChecked(includeComments);
  await dialog.getByRole('button', { name: 'Create link' }).click();
  await expect(field).toHaveValue(LINK);
  if (previous !== null) await expect(field).not.toHaveValue(previous);
  return field.inputValue();
}

/** Opens a link in a new browser, with nothing saved in it, and waits for the graph. */
async function openAsVisitor(browser: Browser, url: string, options: BrowserContextOptions = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
  await expect(graphNodes(page).first()).toBeAttached();
  return page;
}

/** The names of the graphs in the browser's database. Call it once the app has opened the database. */
function storedGraphNames(page: Page): Promise<string[]> {
  return page.evaluate(() => new Promise<string[]>((resolve, reject) => {
    const open = indexedDB.open('chess-graph');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const all = db.transaction('repertoires', 'readonly').objectStore('repertoires').getAll();
      all.onerror = () => reject(all.error);
      all.onsuccess = () => {
        db.close();
        resolve((all.result as Repertoire[]).map((r) => r.name).sort());
      };
    };
  }));
}

interface ExportFile {
  repertoires: Repertoire[];
  nodes: RepertoireNode[];
}

/** Clicks Export in the editor and returns the file. */
async function exportLibrary(page: Page): Promise<{ text: string; data: ExportFile }> {
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const text = await readFile(await (await downloaded).path(), 'utf-8');
  return { text, data: JSON.parse(text) };
}

/** A graph from an export file without its IDs: each position with the moves after it, and each transposition by the moves to its target. */
function describeGraph({ repertoires, nodes }: ExportFile, name: string) {
  const repertoire = repertoires.find((r) => r.name === name)!;
  const byId = new Map(nodes.filter((n) => n.repertoireId === repertoire.id).map((n) => [n.id, n]));
  const pathTo = (id: string): string[] => {
    const node = byId.get(id)!;
    return node.parentId ? [...pathTo(node.parentId), node.move!] : [];
  };
  const describeNode = (node: RepertoireNode): unknown => ({
    move: node.move,
    fen: node.fen,
    comment: node.comment,
    color: node.color,
    tags: node.tags,
    arrows: node.arrows,
    highlightedSquares: node.highlightedSquares,
    transpositions: node.transpositionEdges.map((te) => ({ move: te.move, to: pathTo(te.targetId) })),
    children: node.childIds.map((id) => describeNode(byId.get(id)!)),
  });
  return { name: repertoire.name, side: repertoire.side, root: describeNode(byId.get(repertoire.rootNodeId)!) };
}

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test.beforeEach(async ({ page }) => {
  await resetDatabase(page);
  await openExampleAs(page, NAME);
});

test.describe('sharing', () => {
  test('uploads nothing before Create link', async ({ page }) => {
    const uploads: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/graphs')) uploads.push(request.method());
    });

    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await shareDialog(page).getByLabel('Include comments').uncheck();
    await shareDialog(page).getByLabel('Include comments').check();
    await expect(shareDialog(page)).toContainText("saved on Chess Graph's server");
    expect(uploads).toEqual([]);

    await createLink(page);
    expect(uploads).toEqual(['POST']);
  });

  test('says where the graph goes, who can see it, and that later edits leave it as it is', async ({ page }) => {
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    const dialog = shareDialog(page);
    await expect(dialog).toContainText("saved on Chess Graph's server");
    await expect(dialog).toContainText('Anyone with the link can see the graph');
    await expect(dialog).toContainText("Changes you make later don't change the link's copy");
    await expect(dialog.getByLabel('Include comments')).toBeChecked();
  });

  test('Copy link copies the link and says so', async ({ page }) => {
    const url = await createLink(page);
    await shareDialog(page).getByRole('button', { name: 'Copy link' }).click();

    await expect(shareDialog(page).getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  });

  test('sends no comment text without comments, and everything else the same', async ({ page }) => {
    const sent = async (includeComments: boolean) => {
      const request = page.waitForRequest((r) => r.url().endsWith('/api/graphs') && r.method() === 'POST');
      await createLink(page, { includeComments });
      return (await request).postDataJSON() as { nodes: { comment: string }[] };
    };
    const withComments = await sent(true);
    const withoutComments = await sent(false);

    expect(JSON.stringify(withoutComments)).not.toContain(ROOT_COMMENT);
    expect(withoutComments.nodes.every((n) => n.comment === '')).toBe(true);
    expect(withoutComments).toEqual({ ...withComments, nodes: withComments.nodes.map((n) => ({ ...n, comment: '' })) });
  });

  test('lists the links made for the graph, which Export leaves out and Import keeps', async ({ page }) => {
    const first = await createLink(page);
    const second = await createLink(page, { includeComments: false });
    const links = shareDialog(page).getByTestId('share-link');
    await expect(links).toHaveCount(2);
    await expect(links.nth(0)).toContainText(second);
    await expect(links.nth(0)).toContainText('without comments');
    await expect(links.nth(1)).toContainText(first);
    await expect(links.nth(1)).toContainText('with comments');
    await expect(shareDialog(page)).toContainText('A link can only be deleted from the browser that made it');
    await shareDialog(page).getByRole('button', { name: 'Done' }).click();

    const { text } = await exportLibrary(page);
    expect(text).not.toContain(first.split('/').pop()!);
    expect(text).not.toContain('deleteKey');

    // Replacing everything with the same file keeps the graph's ID, and the links with it
    await page.locator('input[type="file"]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await page.getByRole('button', { name: 'Replace everything' }).click();
    await page.getByTestId('graph-card').filter({ hasText: NAME }).click();
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await expect(shareDialog(page).getByTestId('share-link')).toHaveCount(2);
  });

  test('takes the copy back when this browser cannot keep the key that deletes it', async ({ page, request }) => {
    // The database refuses to save links, as it can when the disk is full
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
        if (this.name === 'sharedLinks') throw new DOMException('The disk is full', 'QuotaExceededError');
        return put.apply(this, args);
      };
    });
    const created = page.waitForResponse((r) => r.url().endsWith('/api/graphs') && r.request().method() === 'POST');
    const removed = page.waitForRequest((r) => r.url().includes('/api/graphs/') && r.method() === 'DELETE');

    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await shareDialog(page).getByRole('button', { name: 'Create link' }).click();
    const { id } = await (await created).json();
    await removed;

    await expect(shareDialog(page).getByRole('alert')).toHaveText('Something went wrong. Try again.');
    await expect(shareDialog(page).getByLabel('Link', { exact: true })).toHaveCount(0);
    await expect.poll(async () => (await request.get(`/api/graphs/${id}`)).status()).toBe(404);
  });

  test.describe('when the server refuses', () => {
    const cases: [string, Parameters<Page['route']>[1], RegExp][] = [
      ['offline', (route) => route.abort('internetdisconnected'), /Couldn't reach Chess Graph's server/],
      ['too many requests', (route) => route.fulfill({ status: 429 }), /Too many links/],
      ['a graph too big', (route) => route.fulfill({ status: 413 }), /too big to share/],
      ['a server problem', (route) => route.fulfill({ status: 500 }), /server had a problem/],
      ['no store set up', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"not-configured"}' }), /Sharing isn't available/],
    ];
    for (const [name, answer, message] of cases) {
      test(`says so for ${name}, and lets the person try again`, async ({ page }) => {
        await page.route('**/api/graphs', answer);
        await page.getByRole('button', { name: 'Share', exact: true }).click();
        await shareDialog(page).getByRole('button', { name: 'Create link' }).click();
        await expect(shareDialog(page).getByRole('alert')).toHaveText(message);
        await expect(shareDialog(page).getByLabel('Link', { exact: true })).toHaveCount(0);

        await page.unroute('**/api/graphs');
        expect(await createLink(page)).toMatch(LINK);
        await expect(shareDialog(page).getByRole('alert')).toHaveCount(0);
      });
    }
  });
});

test.describe('opening a link', () => {
  test('shows the same graph in a browser with nothing saved, which has it once it saves a copy', async ({ page, browser }) => {
    const url = await createLink(page);
    await shareDialog(page).getByRole('button', { name: 'Done' }).click();
    const original = describeGraph((await exportLibrary(page)).data, NAME);
    const nodeCount = await graphNodes(page).count();

    const visitor = await openAsVisitor(browser, url);
    await expect(visitor.locator('header')).toContainText('(white)');
    await expect(graphNodes(visitor)).toHaveCount(nodeCount);
    await expect(visitor.locator('aside')).toContainText(ROOT_COMMENT);
    await expect(visitor.locator('aside')).toContainText('Example');
    const theirOwn = await storedGraphNames(visitor);
    expect(theirOwn).not.toContain(NAME);

    await visitor.getByRole('button', { name: 'Save a copy' }).click();
    await expect(visitor).toHaveURL(/\/repertoire\/[0-9a-f-]{36}$/);
    await expect(visitor.locator('header').getByText(NAME)).toBeVisible();
    expect(await storedGraphNames(visitor)).toEqual([...theirOwn, NAME].sort());
    expect(describeGraph((await exportLibrary(visitor)).data, NAME)).toEqual(original);
  });

  test('the copy can be edited, and the shared graph stays as it was', async ({ page, browser }) => {
    const url = await createLink(page);
    const nodeCount = await graphNodes(page).count();
    const visitor = await openAsVisitor(browser, url);

    await visitor.getByRole('button', { name: 'Save a copy' }).click();
    await visitor.getByTestId('move-input').fill('d4');
    await visitor.keyboard.press('Enter');
    await expect(graphNodes(visitor)).toHaveCount(nodeCount + 1);

    await visitor.goto(url);
    await expect(graphNodes(visitor)).toHaveCount(nodeCount);
  });

  test('keeps the graph as it was, whatever the visitor does', async ({ page, browser }) => {
    const url = await createLink(page);
    const nodeCount = await graphNodes(page).count();
    const visitor = await openAsVisitor(browser, url);
    const fen = visitor.locator('aside').getByText(/ [wb] [KQkq-]+ /).first();

    // No move field, no comment editing and no clearing of arrows
    await expect(visitor.getByTestId('move-input')).toHaveCount(0);
    await expect(visitor.locator('aside').getByRole('button', { name: /^(Edit|Add)$/ })).toHaveCount(0);
    await expect(visitor.getByRole('button', { name: 'Clear annotations' })).toHaveCount(0);

    // No moves on the board, by dragging or by clicking
    const start = await fen.textContent();
    await visitor.locator('[data-square="e2"]').dragTo(visitor.locator('[data-square="e4"]'));
    await visitor.locator('[data-square="d2"]').click();
    await visitor.locator('[data-square="d4"]').click();
    await expect(fen).toHaveText(start!);

    // No highlights from a right click
    await visitor.locator('[data-square="e5"]').click({ button: 'right' });
    expect(await visitor.locator('[data-square="e5"]').getAttribute('style') ?? '').not.toContain('rgba(255, 170, 0');

    // No node menu, and the keys that delete or undo do nothing
    await graphNodes(visitor).nth(1).click({ button: 'right' });
    await expect(visitor.getByRole('menu')).toHaveCount(0);
    await graphNodes(visitor).nth(1).click();
    for (const key of ['Delete', 'Backspace', 'Control+z', 'Control+y']) await visitor.keyboard.press(key);

    await expect(graphNodes(visitor)).toHaveCount(nodeCount);
    expect(await storedGraphNames(visitor)).not.toContain(NAME);
  });

  test('lets the visitor explore: select, move with the keys, collapse, flip, copy and open elsewhere', async ({ page, browser }) => {
    const url = await createLink(page);
    const visitor = await openAsVisitor(browser, url, { permissions: ['clipboard-read', 'clipboard-write'] });
    const fen = visitor.locator('aside').getByText(/ [wb] [KQkq-]+ /).first();
    const start = await fen.textContent();

    // The arrow keys move through the graph
    await expect(async () => {
      await visitor.keyboard.press('ArrowRight');
      await expect(fen).not.toHaveText(start!, { timeout: 1000 });
    }).toPass();
    await visitor.keyboard.press('ArrowLeft');
    await expect(fen).toHaveText(start!);

    // A click selects a node, and a double click collapses it
    const e4 = graphNodes(visitor).filter({ hasText: /^e4/ }).first();
    await e4.click();
    await expect(fen).toHaveText(/ b KQkq - 0 1$/);
    await e4.dblclick();
    await expect(visitor.getByTestId('collapse-badge')).toBeVisible();

    // The board turns round
    const a1 = await visitor.locator('[data-square="a1"]').boundingBox();
    const h8 = await visitor.locator('[data-square="h8"]').boundingBox();
    expect(a1!.y).toBeGreaterThan(h8!.y);
    await visitor.getByRole('button', { name: 'Flip board' }).click();
    await expect(async () => {
      const a1Flipped = await visitor.locator('[data-square="a1"]').boundingBox();
      const h8Flipped = await visitor.locator('[data-square="h8"]').boundingBox();
      expect(a1Flipped!.y).toBeLessThan(h8Flipped!.y);
    }).toPass();

    // The FEN and PGN copy
    await visitor.getByRole('button', { name: 'Copy FEN' }).click();
    expect(await visitor.evaluate(() => navigator.clipboard.readText())).toBe(await fen.textContent());
    await visitor.getByRole('button', { name: 'Copy PGN' }).click();
    expect(await visitor.evaluate(() => navigator.clipboard.readText())).toBe('1. e4');

    // The position opens on Chess.com and Lichess
    const position = encodeURIComponent((await fen.textContent())!);
    await expect(visitor.getByRole('link', { name: 'Chess.com (opens in new tab)' })).toHaveAttribute('href', new RegExp(`fen=${position.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    await expect(visitor.getByRole('link', { name: 'Lichess (opens in new tab)' })).toHaveAttribute('href', /^https:\/\/lichess\.org\/analysis\//);

    // The theme switches
    const dark = await visitor.evaluate(() => document.documentElement.classList.contains('dark'));
    await visitor.getByRole('button', { name: /^Switch to (light|dark) mode$/ }).click();
    expect(await visitor.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(!dark);

    // Flipping changed nothing that was saved
    expect(await storedGraphNames(visitor)).not.toContain(NAME);
  });

  test('stays out of search results and counts as /g/[id] in page views', async ({ page, browser }) => {
    const url = await createLink(page);
    const id = url.split('/').pop()!;
    const visitor = await openAsVisitor(browser, url);
    await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');

    // Stands in for Vercel's script: applies beforeSend, then posts the page view to our own origin
    await visitor.route('https://va.vercel-scripts.com/**', (route) => route.fulfill({
      contentType: 'text/javascript',
      body: `
        let beforeSend = (event) => event;
        window.va = (name, arg) => { if (name === 'beforeSend') beforeSend = arg; };
        (window.vaq || []).forEach((args) => window.va(...args));
        const { url } = beforeSend({ type: 'pageview', url: location.href });
        fetch('/_vercel/insights/view', { method: 'POST', body: JSON.stringify({ url }) });
      `,
    }));
    await visitor.route('**/_vercel/insights/view', (route) => route.fulfill({ body: 'OK' }));
    const [pageView] = await Promise.all([
      visitor.waitForRequest('**/_vercel/insights/view'),
      visitor.reload(),
    ]);
    expect(new URL(pageView.postDataJSON().url).pathname).toBe('/g/[id]');
    expect(JSON.stringify(await pageView.allHeaders())).not.toContain(id);
  });

  test('Report this graph opens a new GitHub issue with only the graph\'s ID', async ({ page, browser }) => {
    const url = await createLink(page);
    const id = url.split('/').pop()!;
    const visitor = await openAsVisitor(browser, url);

    await expect(visitor.getByRole('link', { name: 'Report this graph (opens in new tab)' })).toHaveAttribute(
      'href',
      `https://github.com/NicoDeGiacomo/chess-graph/issues/new?body=${encodeURIComponent(`Shared graph ID: ${id}`)}`,
    );
  });

  test('says when a link does not exist, with links to the home page and the visitor\'s graphs', async ({ page }) => {
    await page.goto('/g/AAAAAAAAAAAA');
    await expect(page.getByRole('heading', { name: 'Graph not found' })).toBeVisible();
    await expect(page.getByText("This link doesn't exist, or the person who shared it deleted it.")).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');

    await page.getByRole('link', { name: 'Open my graphs' }).click();
    await expect(page).toHaveURL('/repertoires');
  });

  test('says when the graph could not be loaded, and tries again', async ({ page, browser }) => {
    const url = await createLink(page);
    const context = await browser.newContext();
    const visitor = await context.newPage();
    await visitor.route('**/api/graphs/*', (route) => route.abort('internetdisconnected'));

    await visitor.goto(url);
    await expect(visitor.getByRole('heading', { name: "Couldn't open the graph" })).toBeVisible();
    await expect(visitor.getByRole('alert')).toContainText("Couldn't reach Chess Graph's server");

    await visitor.unroute('**/api/graphs/*');
    await visitor.getByRole('button', { name: 'Try again' }).click();
    await expect(visitor.getByRole('heading', { level: 1, name: NAME })).toBeVisible();
  });
});

test.describe('deleting a link', () => {
  test('from the Share dialog: the link then says the graph is gone', async ({ page, browser }) => {
    const url = await createLink(page);
    const link = shareDialog(page).getByTestId('share-link');
    await link.getByRole('button', { name: /^Delete link/ }).click();
    await link.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(link).toHaveCount(0);
    await expect(shareDialog(page).getByLabel('Link', { exact: true })).toHaveCount(0);

    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto(url);
    await expect(visitor.getByRole('heading', { name: 'Graph not found' })).toBeVisible();
  });

  test('from the link, even after its graph is deleted, in the browser that made it only', async ({ page, browser }) => {
    const url = await createLink(page);
    await shareDialog(page).getByRole('button', { name: 'Done' }).click();

    // Another browser has no key, so no button
    const visitor = await openAsVisitor(browser, url);
    await expect(visitor.getByRole('button', { name: 'Delete link' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page).toHaveURL('/repertoires');

    await page.goto(url);
    await page.getByRole('button', { name: 'Delete link' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete link' }).click();
    await expect(page.getByRole('heading', { name: 'Link deleted' })).toBeVisible();

    await visitor.reload();
    await expect(visitor.getByRole('heading', { name: 'Graph not found' })).toBeVisible();
  });

  test('fails with a wrong or missing key', async ({ page, request }) => {
    const id = (await createLink(page)).split('/').pop()!;

    expect((await request.delete(`/api/graphs/${id}`, { headers: { Authorization: 'Bearer wrong' } })).status()).toBe(403);
    expect((await request.delete(`/api/graphs/${id}`)).status()).toBe(403);
    expect((await request.get(`/api/graphs/${id}`)).status()).toBe(200);
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('Share is in the Graph actions menu, before Export', async ({ page }) => {
    await page.getByRole('button', { name: 'Graph actions' }).click();
    const items = page.getByRole('menu', { name: 'Graph actions' }).getByRole('menuitem');
    const labels = await items.allTextContents();
    expect(labels.indexOf('Share')).toBe(labels.indexOf('Export') - 1);

    await items.filter({ hasText: 'Share' }).click();
    expect(await createLink(page)).toMatch(LINK);
  });

  test('the shared page starts on the graph, switches to the board, and never scrolls sideways', async ({ page, browser }) => {
    await page.getByRole('button', { name: 'Graph actions' }).click();
    await page.getByRole('menuitem', { name: 'Share' }).click();
    const url = await createLink(page);

    const visitor = await openAsVisitor(browser, url, { viewport: { width: 390, height: 844 } });
    await expect(graphNodes(visitor).first()).toBeVisible();
    await expect(visitor.getByRole('button', { name: 'Flip board' })).toBeHidden();
    expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await visitor.getByRole('button', { name: 'Show board view' }).click();
    await expect(visitor.getByRole('button', { name: 'Flip board' })).toBeVisible();
    expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await visitor.getByRole('button', { name: 'Shared graph actions' }).click();
    await expect(visitor.getByRole('menuitem', { name: 'Report this graph' })).toBeVisible();
  });
});
