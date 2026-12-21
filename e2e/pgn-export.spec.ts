import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { Chess } from 'chess.js';

const graphNodes = (page: Page) => page.locator('[data-testid^="rf__node-"]');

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

async function openGraph(page: Page, name: string) {
  await page.getByTestId('graph-card').filter({ hasText: name }).click();
  // Phones show the board and keep the graph out of sight
  await expect(page.getByRole('button', { name: 'Flip board' })).toBeVisible();
  await expect(graphNodes(page).first()).toBeAttached();
}

/** Clicks the action and returns the downloaded file's name and text. */
async function download(page: Page, click: () => Promise<void>) {
  const downloaded = page.waitForEvent('download');
  await click();
  const file = await downloaded;
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf-8') };
}

test.beforeEach(async ({ page }) => {
  await resetDatabase(page);
});

test('Export PGN downloads the open graph as a PGN game that reads back as the same graph', async ({ page }) => {
  await openGraph(page, '1.e4 Repertoire');
  const nodeCount = await graphNodes(page).count();

  const pgn = await download(page, () => page.getByRole('button', { name: 'Export PGN' }).click());

  expect(pgn.name).toBe('1.e4 Repertoire.pgn');
  expect(pgn.text).toMatch(/^\[Event "1\.e4 Repertoire"\]\n/);
  expect(pgn.text).toContain('{Example 1.e4 repertoire for White.');
  expect(pgn.text).toContain('1. e4 e5 2. Nf3 d6');
  // A parser that follows the PGN standard reads it
  const chess = new Chess();
  chess.loadPgn(pgn.text);
  expect(chess.history().slice(0, 4)).toEqual(['e4', 'e5', 'Nf3', 'd6']);

  // Importing it into an empty graph builds the same number of positions
  await page.getByRole('link', { name: 'Back to all graphs' }).click();
  await openGraph(page, 'My Initial Graph');
  await expect(graphNodes(page)).toHaveCount(1);
  await page.getByTestId('import-pgn-btn').click();
  await page.getByTestId('pgn-textarea').fill(pgn.text);
  await page.getByTestId('pgn-import-btn').click();
  await expect(page.getByTestId('pgn-import-result')).toContainText('Imported 1 game');
  await expect(page.getByTestId('pgn-toggle-errors')).toHaveCount(0);
  await page.getByTestId('pgn-done-btn').click();
  await expect(graphNodes(page)).toHaveCount(nodeCount);
});

test('Export PGN takes in moves just added', async ({ page }) => {
  await openGraph(page, 'My Initial Graph');
  await page.getByTestId('import-pgn-btn').click();
  await page.getByTestId('pgn-textarea').fill('1. d4 d5 (1... Nf6 2. c4) 2. c4 *');
  await page.getByTestId('pgn-import-btn').click();
  await page.getByTestId('pgn-done-btn').click();

  const pgn = await download(page, () => page.getByRole('button', { name: 'Export PGN' }).click());

  expect(pgn.name).toBe('My Initial Graph.pgn');
  expect(pgn.text).toContain('\n\n1. d4 d5 (1... Nf6 2. c4) 2. c4 *\n');
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('Export PGN is in the graph actions menu', async ({ page }) => {
    await openGraph(page, '1.e4 Repertoire');
    await page.getByRole('button', { name: 'Graph actions' }).click();

    const pgn = await download(page, () =>
      page.getByRole('menu', { name: 'Graph actions' }).getByRole('menuitem', { name: 'Export PGN' }).click(),
    );

    expect(pgn.name).toBe('1.e4 Repertoire.pgn');
    expect(pgn.text).toContain('1. e4 e5 2. Nf3 d6');
  });
});
