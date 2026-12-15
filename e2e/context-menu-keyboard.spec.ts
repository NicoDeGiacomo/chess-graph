import { test, expect, type Page } from '@playwright/test';

/** Wait for DB writes to flush and graph animations to settle */
async function waitForSettle(page: Page) {
  await page.waitForTimeout(400);
}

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
  await expect(page.locator('[data-testid^="rf__node-"]').first()).toBeVisible();
}

const menu = (page: Page) => page.getByRole('menu');
/** The selected node's position, which is different for every node in the graph's first moves */
const selectedFen = (page: Page) => page.locator('aside').getByText(/ [wb] [KQkq-]+ /).first();

/** A node with children and no tags. Nodes are in a random order, so the first one could be any node */
const targetNode = (page: Page) => page.locator('.react-flow__node').filter({ hasText: /^e5/ });

async function openMenu(page: Page) {
  await targetNode(page).click({ button: 'right' });
  await expect(menu(page).getByRole('menuitem').first()).toBeFocused();
}

async function addTag(page: Page, tag: string) {
  await openMenu(page);
  await menu(page).getByRole('menuitem', { name: 'Add Tag' }).click();
  await page.getByPlaceholder('Tag name...').fill(tag);
  await page.keyboard.press('Enter');
  await expect(menu(page)).toHaveCount(0);
  await waitForSettle(page);
}

const removeTagButton = (page: Page, tag: string) =>
  menu(page).getByRole('button', { name: `Remove tag: ${tag}` });

async function removeTag(page: Page, tag: string) {
  await removeTagButton(page, tag).click();
  await expect(removeTagButton(page, tag)).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await resetAndEnterEditor(page, '1.e4 Repertoire');
});

test.describe('with a selected node that has a parent, a child and siblings', () => {
  let before: string;

  test.beforeEach(async ({ page }) => {
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    before = (await selectedFen(page).textContent())!;
    await openMenu(page);
  });

  test('up and down move through the menu items and wrap around', async ({ page }) => {
    const items = menu(page).getByRole('menuitem');
    await page.keyboard.press('ArrowDown');
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(items.last()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(items.first()).toBeFocused();
    await expect(selectedFen(page)).toHaveText(before);
  });

  for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    test(`${key} moves through the graph only once the menu is closed`, async ({ page }) => {
      await page.keyboard.press(key);
      await expect(menu(page)).toBeVisible();
      await expect(selectedFen(page)).toHaveText(before);

      await page.keyboard.press('Escape');
      await expect(menu(page)).toHaveCount(0);
      await page.keyboard.press(key);
      await expect(selectedFen(page)).not.toHaveText(before);
    });
  }

  test('arrow keys on a color swatch keep the menu open and the selection unchanged', async ({ page }) => {
    await menu(page).getByRole('menuitem', { name: 'Change Color' }).click();
    const swatch = menu(page).getByRole('button', { name: /^Set color to / }).nth(1);

    for (const key of ['ArrowLeft', 'ArrowRight']) {
      await swatch.focus();
      await page.keyboard.press(key);
      await expect(swatch).toBeFocused();
      await expect(selectedFen(page)).toHaveText(before);
    }
    for (const key of ['ArrowUp', 'ArrowDown']) {
      await swatch.focus();
      await page.keyboard.press(key);
      await expect(menu(page)).toBeVisible();
      await expect(selectedFen(page)).toHaveText(before);
    }
  });

  test.describe('after a tag is removed', () => {
    test.beforeEach(async ({ page }) => {
      await page.keyboard.press('Escape');
      await addTag(page, 'sharp');
      await openMenu(page);
      await removeTag(page, 'sharp');
    });

    test('down goes to the first menu item', async ({ page }) => {
      await page.keyboard.press('ArrowDown');
      await expect(menu(page).getByRole('menuitem').first()).toBeFocused();
      await expect(selectedFen(page)).toHaveText(before);
    });

    test('up goes to the last menu item', async ({ page }) => {
      await page.keyboard.press('ArrowUp');
      await expect(menu(page).getByRole('menuitem').last()).toBeFocused();
      await expect(selectedFen(page)).toHaveText(before);
    });

    for (const key of ['ArrowLeft', 'ArrowRight']) {
      test(`${key} does nothing`, async ({ page }) => {
        await page.keyboard.press(key);
        await waitForSettle(page);
        await expect(menu(page)).toBeFocused();
        await expect(selectedFen(page)).toHaveText(before);
      });
    }
  });

  const unfocusableParts = [
    // Near the left edge, away from the remove button
    { name: "a tag's text", click: (page: Page) => menu(page).getByText('sharp').click({ position: { x: 8, y: 8 } }) },
    { name: 'a divider', click: (page: Page) => menu(page).locator('.border-t').first().click() },
  ];
  for (const part of unfocusableParts) {
    test(`arrow keys and Escape stay in the menu after a click on ${part.name}`, async ({ page }) => {
      await page.keyboard.press('Escape');
      await addTag(page, 'sharp');

      for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
        await openMenu(page);
        await part.click(page);
        await expect(menu(page)).toBeFocused();

        await page.keyboard.press(key);
        await waitForSettle(page);
        await expect(menu(page)).toBeVisible();
        await expect(selectedFen(page)).toHaveText(before);

        await page.keyboard.press('Escape');
        await expect(menu(page)).toHaveCount(0);
      }
    });
  }
});

test('the right key expands a collapsed node only once the menu is closed', async ({ page }) => {
  const badge = page.getByTestId('collapse-badge');
  await targetNode(page).dblclick();
  await expect(badge).toHaveCount(1);
  await openMenu(page);

  await page.keyboard.press('ArrowRight');
  // Expanding takes more than one render, so checking at once would miss it
  await waitForSettle(page);
  await expect(menu(page)).toBeVisible();
  await expect(badge).toHaveCount(1);

  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await expect(badge).toHaveCount(0);
});

test('left and right move the text cursor in the tag field', async ({ page }) => {
  await openMenu(page);
  await menu(page).getByRole('menuitem', { name: 'Add Tag' }).click();
  const field = page.getByPlaceholder('Tag name...');
  await expect(field).toBeFocused();

  await page.keyboard.type('ad');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('b');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('e');
  await expect(field).toHaveValue('abde');
});

test("Escape closes the menu after the node's only tag is removed with the mouse", async ({ page }) => {
  await addTag(page, 'sharp');
  await openMenu(page);
  await removeTag(page, 'sharp');
  await expect(menu(page)).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
});

test('Escape closes the menu after a tag is removed with the keyboard', async ({ page }) => {
  await addTag(page, 'sharp');
  await openMenu(page);
  await removeTagButton(page, 'sharp').focus();
  await page.keyboard.press('Enter');
  await expect(removeTagButton(page, 'sharp')).toHaveCount(0);
  await expect(menu(page)).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
});

test('Escape closes the menu after a tag is removed with the tag field open', async ({ page }) => {
  await addTag(page, 'sharp');
  await openMenu(page);
  await menu(page).getByRole('menuitem', { name: 'Add Tag' }).click();
  await expect(page.getByPlaceholder('Tag name...')).toBeFocused();
  await removeTag(page, 'sharp');
  await expect(menu(page)).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
});

test.describe('after one of two tags is removed', () => {
  test.beforeEach(async ({ page }) => {
    await addTag(page, 'sharp');
    await addTag(page, 'gambit');
    await openMenu(page);
    // Without focus on the menu, Tab would still reach a tag that comes after the removed one
    await removeTag(page, 'gambit');
    await expect(removeTagButton(page, 'sharp')).toBeVisible();
  });

  test('Escape closes the menu', async ({ page }) => {
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
  });

  test("Tab goes to the other tag's remove button", async ({ page }) => {
    await page.keyboard.press('Tab');
    await expect(removeTagButton(page, 'sharp')).toBeFocused();
  });
});
