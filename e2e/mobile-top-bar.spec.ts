import { test, expect, type Page } from '@playwright/test';

async function resetAndEnterEditor(page: Page, graphName: string) {
  await page.goto('/repertoires');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('chess-graph');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  }));
  await page.reload();
  await page.locator('[data-testid="graph-card"]').filter({ hasText: graphName }).click();
  await expect(page.getByRole('button', { name: 'Flip board' })).toBeVisible();
}

const menuButton = (page: Page) => page.getByRole('button', { name: 'Graph actions' });
const menu = (page: Page) => page.getByRole('menu', { name: 'Graph actions' });

/** The actions wide screens show in the bar itself */
const barActions = ['Rename', 'Clear', 'Delete', 'Export', 'Import', 'Import PGN', 'Export PGN'];

async function chooseAction(page: Page, name: string) {
  await menuButton(page).click();
  await menu(page).getByRole('menuitem', { name, exact: true }).click();
  await expect(menu(page)).toHaveCount(0);
}

async function rename(page: Page, name: string) {
  await chooseAction(page, 'Rename');
  const input = page.getByRole('textbox', { name: 'Graph name' });
  await expect(input).toBeFocused();
  await input.fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('header')).toContainText(name);
}

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await resetAndEnterEditor(page, 'My Initial Graph');
  });

  for (const width of [320, 390]) {
    test(`the bar fits a ${width}px screen with a long graph name`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await rename(page, 'Najdorf Sicilian with every sideline I have ever played');

      const header = page.locator('header');
      expect(await header.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      for (const name of ['Toggle graph list', 'Undo', 'Redo', /Switch to (light|dark) mode/, 'Graph actions']) {
        await expect(header.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
      }
      await expect(header.getByRole('link', { name: 'Back to all graphs' })).toBeInViewport({ ratio: 1 });
      // One line: a wrapped name would be taller than the bar
      const name = await header.getByText('Najdorf Sicilian').boundingBox();
      expect(name!.height).toBeLessThan(24);
    });
  }

  test('the menu opens fully on screen and holds every action', async ({ page }) => {
    await menuButton(page).click();
    await expect(menu(page).getByRole('menuitem')).toHaveText([
      'Rename', 'Share', 'Export', 'Import', 'Import PGN', 'Export PGN', 'Clear', 'Delete',
    ]);
    await expect(menu(page)).toBeInViewport({ ratio: 1 });
  });

  test('menu actions do what their buttons do', async ({ page }) => {
    await chooseAction(page, 'Share');
    await expect(page.getByRole('heading', { name: 'Share' })).toBeVisible();
    await page.keyboard.press('Escape');

    await chooseAction(page, 'Import PGN');
    await expect(page.getByRole('heading', { name: 'Import PGN' })).toBeVisible();
    await page.keyboard.press('Escape');

    const download = page.waitForEvent('download');
    await chooseAction(page, 'Export');
    expect((await download).suggestedFilename()).toMatch(/^chess-graph-export-.*\.json$/);

    const chooser = page.waitForEvent('filechooser');
    await chooseAction(page, 'Import');
    await chooser;

    await chooseAction(page, 'Clear');
    await expect(page.getByRole('heading', { name: 'Clear Graph' })).toBeVisible();
    await page.keyboard.press('Escape');

    await chooseAction(page, 'Delete');
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.locator('[data-testid="graph-card"] h3')).toHaveText(['1.e4 Repertoire']);
  });

  test('the menu closes on Escape and on a tap outside', async ({ page }) => {
    await menuButton(page).click();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await expect(menuButton(page)).toBeFocused();

    await menuButton(page).click();
    await page.locator('header').click({ position: { x: 100, y: 5 } });
    await expect(menu(page)).toHaveCount(0);
  });
});

test.describe('phone, with moves in the graph', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('arrow keys move through the menu and not through the graph', async ({ page }) => {
    await resetAndEnterEditor(page, '1.e4 Repertoire');
    const fen = page.locator('aside').getByText(/ [wb] [KQkq-]+ /).first();
    const start = await fen.textContent();
    // The graph shows just before the page listens for keys, and a key pressed in between does nothing
    await expect(async () => {
      await page.keyboard.press('ArrowRight');
      await expect(fen).not.toHaveText(start!, { timeout: 1000 });
    }).toPass();
    // Go to a node that has siblings, where the down key would select another node
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await expect(fen).toHaveText(/ w .* 3$/);
    const before = await fen.textContent();

    await menuButton(page).click();
    await expect(menu(page).getByRole('menuitem', { name: 'Rename' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu(page).getByRole('menuitem', { name: 'Share' })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(menu(page).getByRole('menuitem', { name: 'Delete' })).toBeFocused();
    await expect(fen).toHaveText(before!);
    for (const key of ['ArrowLeft', 'ArrowRight']) {
      await page.keyboard.press(key);
      await expect(menu(page).getByRole('menuitem', { name: 'Delete' })).toBeFocused();
      await expect(fen).toHaveText(before!);
    }

    // Without the menu, the same key does move the selection
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowDown');
    await expect(fen).not.toHaveText(before!);
  });
});

test('wide screens show the actions in the bar and no menu', async ({ page }) => {
  await resetAndEnterEditor(page, 'My Initial Graph');
  await expect(menuButton(page)).toBeHidden();
  for (const name of barActions) {
    await expect(page.locator('header').getByRole('button', { name, exact: true })).toBeVisible();
  }
});

test('the bar fits the narrowest screen that shows the actions in it', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await resetAndEnterEditor(page, 'My Initial Graph');
  await page.locator('header').getByRole('button', { name: 'Rename', exact: true }).click();
  await page.getByRole('textbox', { name: 'Graph name' }).fill('Najdorf Sicilian with every sideline I have ever played');
  await page.getByRole('button', { name: 'Save' }).click();

  const header = page.locator('header');
  await expect(header).toContainText('Najdorf Sicilian');
  expect(await header.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  for (const name of barActions) {
    await expect(header.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
  }
});
