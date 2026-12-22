import { test, expect, type Locator, type Page } from '@playwright/test';

// ─── Helpers ──────────────────────────────────────────────────────────

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

const nodes = (page: Page) => page.locator('[data-testid^="rf__node-"]');
const selectedFen = (page: Page) => page.locator('aside').getByText(/ [wb] [KQkq-]+ /).first();
const dialog = (page: Page, title: string | RegExp) => page.getByRole('dialog', { name: title });

/** Whether the focus is on the dialog or on something in it. */
const hasFocus = (box: Locator) => box.evaluate((el) => el.contains(document.activeElement));

/** Wait for DB writes to flush and graph animations to settle */
async function waitForSettle(page: Page) {
  await page.waitForTimeout(400);
}

async function playMove(page: Page, move: string) {
  await page.getByTestId('move-input').fill(move);
  await page.getByTestId('move-input').press('Enter');
}

const openImportPgn = (page: Page) => page.getByTestId('import-pgn-btn').click();

/** Opens the comment of 1.e4, the last move played. */
async function openEditComment(page: Page) {
  await page.locator('.react-flow__node').filter({ hasText: /^e4/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Edit Comment' }).click();
}

/** An export file with one empty graph. */
const ONE_GRAPH = {
  version: 3,
  repertoires: [{ id: 'g', name: 'Shared', side: 'white', rootNodeId: 'g0', folderId: null, createdAt: 1000, updatedAt: 1000 }],
  nodes: [{
    id: 'g0', repertoireId: 'g', move: null, fen: START, parentId: null, comment: '', color: '#3f3f46',
    tags: [], childIds: [], transpositionEdges: [], arrows: [], highlightedSquares: [],
  }],
  folders: [],
};

interface DialogCase {
  title: string | RegExp;
  open: (page: Page) => Promise<void>;
  /** How many positions the graph has while the dialog is open. */
  nodeCount: number;
}

const DIALOGS: Record<string, DialogCase> = {
  'Delete Graph': {
    title: 'Delete Graph',
    open: (page) => page.getByRole('button', { name: 'Delete', exact: true }).click(),
    nodeCount: 2,
  },
  'Clear Graph': {
    title: 'Clear Graph',
    open: (page) => page.getByRole('button', { name: 'Clear', exact: true }).click(),
    nodeCount: 2,
  },
  'Import Failed': {
    title: 'Import Failed',
    open: (page) => page.locator('input[type="file"][accept=".json"]').setInputFiles({
      name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('not valid json!!!'),
    }),
    nodeCount: 2,
  },
  'Import': {
    title: /^Import$/,
    open: (page) => page.locator('input[type="file"][accept=".json"]').setInputFiles({
      name: 'graphs.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(ONE_GRAPH)),
    }),
    nodeCount: 2,
  },
  'Import PGN': {
    title: 'Import PGN',
    open: openImportPgn,
    nodeCount: 2,
  },
  'Import PGN showing its result': {
    title: 'Import PGN',
    open: async (page) => {
      await openImportPgn(page);
      await page.getByTestId('pgn-textarea').fill('1. d4 *');
      await page.getByTestId('pgn-import-btn').click();
      await expect(page.getByTestId('pgn-import-result')).toBeVisible();
    },
    nodeCount: 3,
  },
  'Edit Comment': {
    title: /^Edit Comment/,
    open: openEditComment,
    nodeCount: 2,
  },
};

/** Starts with 1.e4 in the graph, the starting position selected, and one change to undo and one to redo. */
test.beforeEach(async ({ page }) => {
  await page.goto('/repertoires');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('chess-graph');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  }));
  await page.reload();
  await page.getByTestId('graph-card').filter({ hasText: 'My Initial Graph' }).click();
  await playMove(page, 'e4');
  await expect(nodes(page)).toHaveCount(2);
  await playMove(page, 'e5');
  await expect(nodes(page)).toHaveCount(3);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(nodes(page)).toHaveCount(2);
  await expect(selectedFen(page)).toHaveText(START);
});

// ─── Every dialog ─────────────────────────────────────────────────────

for (const [name, { title, open, nodeCount }] of Object.entries(DIALOGS)) {
  test.describe(name, () => {
    for (const [focus, moveFocus] of [
      ['nothing', (page: Page) => dialog(page, title).getByRole('heading').click()],
      ['a button', (page: Page) => dialog(page, title).getByRole('button').first().focus()],
    ] as const) {
      test(`with focus on ${focus}, arrow keys, undo and redo do not change the page behind it`, async ({ page }) => {
        // The browser's own undo changes the text field used last, even when the focus is somewhere else
        const moveInput = page.getByTestId('move-input');
        await moveInput.pressSequentially('Nf');
        await open(page);
        await moveFocus(page);

        for (const key of ['ArrowRight', 'Control+z', 'Control+y']) {
          await page.keyboard.press(key);
          await waitForSettle(page);
          await expect(selectedFen(page)).toHaveText(START);
          await expect(nodes(page)).toHaveCount(nodeCount);
          await expect(moveInput).toHaveValue('Nf');
        }
        await expect(dialog(page, title)).toBeVisible();

        // What was saved is what the page shows after loading again
        await page.reload();
        await expect(nodes(page).first()).toBeVisible();
        await waitForSettle(page);
        await expect(nodes(page)).toHaveCount(nodeCount);
      });
    }

    test('keys pressed the moment it shows do not reach the graph', async ({ page }) => {
      // Runs as soon as the dialog is in the page, which is sooner than Playwright can press a key
      await page.evaluate(() => {
        new MutationObserver((_, observer) => {
          const dialog = document.querySelector('[role="dialog"]');
          if (!dialog) return;
          observer.disconnect();
          for (const init of [{ key: 'ArrowRight' }, { key: 'z', ctrlKey: true }]) {
            dialog.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }));
          }
          document.body.dataset.keysPressed = 'true';
        }).observe(document.body, { childList: true, subtree: true });
      });
      await open(page);
      await expect(dialog(page, title)).toBeVisible();
      await expect(page.locator('body')).toHaveAttribute('data-keys-pressed', 'true');
      await waitForSettle(page);
      await expect(selectedFen(page)).toHaveText(START);
      await expect(nodes(page)).toHaveCount(nodeCount);
    });

    test('focus starts in it, and Tab and Shift+Tab keep it there', async ({ page }) => {
      const box = dialog(page, title);
      await open(page);
      await expect(box).toBeVisible();
      await expect.poll(() => hasFocus(box)).toBe(true);

      // More presses than the dialog has controls, so each key goes past both ends
      for (const key of ['Tab', 'Shift+Tab']) {
        for (let i = 0; i < 6; i++) {
          await page.keyboard.press(key);
          expect(await hasFocus(box), `after ${i + 1} × ${key}`).toBe(true);
        }
      }
      await expect(box).toBeVisible();
      await expect(nodes(page)).toHaveCount(nodeCount);
    });

    test('focus that moves behind it some other way comes back to it, so Enter does nothing there', async ({ page }) => {
      // As a phone keyboard's arrows, a find-in-page match or code on the page can move it
      const box = dialog(page, title);
      await open(page);
      await expect(box).toBeVisible();
      await page.getByRole('button', { name: 'Undo' }).focus();
      await expect.poll(() => hasFocus(box)).toBe(true);

      await page.keyboard.press('Enter');
      await waitForSettle(page);
      await expect(nodes(page)).toHaveCount(nodeCount);
    });

    test('Escape closes it, and then the keys work on the graph again', async ({ page }) => {
      await open(page);
      await expect(dialog(page, title)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog(page, title)).toHaveCount(0);

      await page.keyboard.press('ArrowRight');
      await expect(selectedFen(page)).toHaveText(AFTER_E4);
      await page.keyboard.press('Control+z');
      await expect(nodes(page)).toHaveCount(nodeCount - 1);
      await page.keyboard.press('Control+y');
      await expect(nodes(page)).toHaveCount(nodeCount);
    });
  });
}

// ─── Buttons ──────────────────────────────────────────────────────────

test('Tab, Space and Enter work on the buttons', async ({ page }) => {
  const clearGraph = dialog(page, 'Clear Graph');
  await DIALOGS['Clear Graph'].open(page);
  await clearGraph.getByRole('button', { name: 'Cancel' }).focus();
  await page.keyboard.press('Space');
  await expect(clearGraph).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(2);

  await DIALOGS['Clear Graph'].open(page);
  await clearGraph.getByRole('button', { name: 'Cancel' }).focus();
  await page.keyboard.press('Tab');
  await expect(clearGraph.getByRole('button', { name: 'Clear' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(clearGraph).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(1);
});

test('Tab goes round the buttons, from the last to the first, and Shift+Tab goes back', async ({ page }) => {
  const clearGraph = dialog(page, 'Clear Graph');
  const cancel = clearGraph.getByRole('button', { name: 'Cancel' });
  const clear = clearGraph.getByRole('button', { name: 'Clear' });
  await DIALOGS['Clear Graph'].open(page);
  await expect(clearGraph).toBeFocused();

  for (const button of [cancel, clear, cancel]) {
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
  }
  await page.keyboard.press('Shift+Tab');
  await expect(clear).toBeFocused();
});

test('Tab focuses the dialog itself when none of its buttons can take the focus', async ({ page }) => {
  // As in Import while it saves, when Chrome moves the focus off the disabled button to the page
  const clearGraph = dialog(page, 'Clear Graph');
  await DIALOGS['Clear Graph'].open(page);
  await clearGraph.getByRole('button').evaluateAll((buttons) => {
    for (const button of buttons) (button as HTMLButtonElement).disabled = true;
  });

  for (const key of ['Tab', 'Shift+Tab']) {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press(key);
    await expect(clearGraph).toBeFocused();
  }
});

// ─── Text fields ──────────────────────────────────────────────────────

for (const [name, open] of [['Import PGN', openImportPgn], ['Edit Comment', openEditComment]] as const) {
  test(`typing, arrow keys and undo work in the text field of ${name}`, async ({ page }) => {
    const field = dialog(page, DIALOGS[name].title).getByRole('textbox');
    await open(page);
    await expect(field).toBeFocused();

    await page.keyboard.type('1. e4');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.type('d');
    await expect(field).toHaveValue('1. ed4');
    await page.keyboard.press('Control+z');
    await expect(field).toHaveValue('1. e4');

    await expect(selectedFen(page)).toHaveText(START);
    await expect(nodes(page)).toHaveCount(2);
  });

  test(`undo in the empty text field of ${name} does not change the move field behind it`, async ({ page }) => {
    // The browser's own undo would change the text field used before, and move the focus to it
    const moveInput = page.getByTestId('move-input');
    await moveInput.pressSequentially('Nf');
    const field = dialog(page, DIALOGS[name].title).getByRole('textbox');
    await open(page);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('');

    await page.keyboard.press('Control+z');
    await waitForSettle(page);

    await expect(moveInput).toHaveValue('Nf');
    await expect(field).toBeFocused();
  });

  test(`undo after clicking the title of ${name} keeps the typed text`, async ({ page }) => {
    const field = dialog(page, DIALOGS[name].title).getByRole('textbox');
    await open(page);
    await page.keyboard.type('1. e4');
    await dialog(page, DIALOGS[name].title).getByRole('heading').click();
    await page.keyboard.press('Control+z');
    await waitForSettle(page);

    await expect(field).toHaveValue('1. e4');
    await expect(nodes(page)).toHaveCount(2);
  });
}

// ─── Edit Comment ─────────────────────────────────────────────────────

const commentField = (page: Page) => dialog(page, /^Edit Comment/).getByRole('textbox');

test('Escape closes Edit Comment when the focus is not in its text field', async ({ page }) => {
  const editComment = dialog(page, /^Edit Comment/);
  await openEditComment(page);
  await page.keyboard.type('Best by test');
  await editComment.getByRole('heading').click();
  await expect(commentField(page)).not.toBeFocused();

  await page.keyboard.press('Escape');
  await expect(editComment).toHaveCount(0);

  await openEditComment(page);
  await expect(commentField(page)).toHaveValue('');
});

test('Control+Enter on a button of Edit Comment does not save', async ({ page }) => {
  await openEditComment(page);
  await page.keyboard.type('Best by test');
  await dialog(page, /^Edit Comment/).getByRole('button', { name: 'Cancel' }).focus();
  await page.keyboard.press('Control+Enter');
  await expect(commentField(page)).toHaveValue('Best by test');
});

for (const key of ['Control+Enter', 'Meta+Enter']) {
  test(`${key} saves the comment and Escape does not`, async ({ page }) => {
    await openEditComment(page);
    await page.keyboard.type('Best by test');
    await page.keyboard.press(key);
    await expect(commentField(page)).toHaveCount(0);

    await openEditComment(page);
    await expect(commentField(page)).toHaveValue('Best by test');
    await page.keyboard.type('!');
    await page.keyboard.press('Escape');
    await expect(commentField(page)).toHaveCount(0);

    await openEditComment(page);
    await expect(commentField(page)).toHaveValue('Best by test');
  });
}
