import { test, expect, type Page } from '@playwright/test';

async function dragPiece(page: Page, from: string, to: string) {
  const fromBox = (await page.locator(`[data-square="${from}"]`).boundingBox())!;
  const toBox = (await page.locator(`[data-square="${to}"]`).boundingBox())!;
  await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 10 });
  await page.mouse.up();
}

const nodes = (page: Page) => page.locator('[data-testid^="rf__node-"]');

/** Plays the moves on the board, from the start, and waits for each node. */
async function play(page: Page, ...moves: [string, string][]) {
  for (const [from, to] of moves) {
    const count = await nodes(page).count();
    await dragPiece(page, from, to);
    await expect(nodes(page)).toHaveCount(count + 1);
  }
}

/** The number of nodes of the open graph that are saved in the browser's database. */
async function savedNodeCount(page: Page): Promise<number> {
  const repertoireId = page.url().split('/repertoire/')[1];
  return page.evaluate((id) => new Promise<number>((resolve, reject) => {
    const req = indexedDB.open('chess-graph');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const getAll = db.transaction('nodes', 'readonly').objectStore('nodes').getAll();
      getAll.onsuccess = () => {
        db.close();
        resolve((getAll.result as { repertoireId: string }[]).filter((n) => n.repertoireId === id).length);
      };
      getAll.onerror = () => reject(getAll.error);
    };
  }), repertoireId);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/repertoires');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('chess-graph');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  }));
  await page.reload();
  await page.locator('[data-testid="graph-card"]').filter({ hasText: 'My Initial Graph' }).click();
  await expect(nodes(page).first()).toBeVisible({ timeout: 5000 });
});

test('Backspace deletes the selected node and the moves after it, and Ctrl+Z brings them back', async ({ page }) => {
  await play(page, ['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3']);
  await page.keyboard.press('ArrowLeft');

  await page.keyboard.press('Backspace');
  await expect(nodes(page)).toHaveCount(2);

  await page.keyboard.press('Control+z');
  await expect(nodes(page)).toHaveCount(4);
});

test('Delete deletes the selected node too, as Windows keyboards have it', async ({ page }) => {
  await play(page, ['e2', 'e4']);

  await page.keyboard.press('Delete');
  await expect(nodes(page)).toHaveCount(1);
});

test('after a delete the node before it is selected, so the next Backspace deletes that one', async ({ page }) => {
  await play(page, ['e2', 'e4'], ['e7', 'e5']);

  await page.keyboard.press('Backspace');
  await expect(nodes(page)).toHaveCount(2);
  await page.keyboard.press('Backspace');
  await expect(nodes(page)).toHaveCount(1);
});

test('the deleted node stays deleted after a reload', async ({ page }) => {
  await play(page, ['e2', 'e4']);

  await page.keyboard.press('Backspace');
  await expect(nodes(page)).toHaveCount(1);
  // The graph is saved in the background, and a reload straight away can come before the save
  await expect.poll(() => savedNodeCount(page)).toBe(1);
  await page.reload();
  await expect(nodes(page).first()).toBeVisible();
  await expect(nodes(page)).toHaveCount(1);
});

test('Backspace in the move field deletes a letter and no node', async ({ page }) => {
  await play(page, ['e2', 'e4']);
  const field = page.getByPlaceholder('Type a move…');
  await field.fill('Nf6');

  await field.press('Backspace');

  await expect(field).toHaveValue('Nx');
  await expect(nodes(page)).toHaveCount(2);
});

test('Backspace on the starting position deletes nothing, and Ctrl+Z still undoes the last move', async ({ page }) => {
  await play(page, ['e2', 'e4']);
  await page.keyboard.press('ArrowLeft');

  await page.keyboard.press('Backspace');
  await expect(nodes(page)).toHaveCount(2);

  await page.keyboard.press('Control+z');
  await expect(nodes(page)).toHaveCount(1);
});

test('holding Backspace down deletes one node, and not the line back to the start', async ({ page }) => {
  await play(page, ['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3']);

  // A key held down sends more keydown events, marked as repeats
  await page.keyboard.down('Backspace');
  await page.keyboard.down('Backspace');
  await page.keyboard.down('Backspace');
  await page.keyboard.up('Backspace');

  await expect(nodes(page)).toHaveCount(3);
});

test('Backspace while the menu of another node is open does not delete the selected node', async ({ page }) => {
  await play(page, ['e2', 'e4'], ['e7', 'e5']);
  await nodes(page).filter({ hasText: 'e4' }).click({ button: 'right' });
  await expect(page.getByRole('menu')).toBeVisible();

  await page.keyboard.press('Backspace');

  await expect(nodes(page)).toHaveCount(3);
});

test('with the graph unlocked, Backspace leaves nodes that are only selected in the graph view', async ({ page }) => {
  await play(page, ['e2', 'e4']);
  // The start position is the selected node
  await page.keyboard.press('ArrowLeft');
  await page.locator('.react-flow__controls-interactive').click();
  // The view zooms to fit the new node first, which moves it
  await page.waitForTimeout(400);

  // Shift and a drag around e4 select it in the graph view alone
  const box = (await nodes(page).filter({ hasText: 'e4' }).boundingBox())!;
  await page.keyboard.down('Shift');
  await page.mouse.move(box.x - 20, box.y - 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 20, box.y + box.height + 20, { steps: 10 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(nodes(page).filter({ hasText: 'e4' })).toHaveClass(/selected/);

  await page.keyboard.press('Backspace');

  await expect(nodes(page)).toHaveCount(2);
});
