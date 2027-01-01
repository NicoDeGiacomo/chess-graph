import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import type { ExportData, Folder, Repertoire, RepertoireNode } from '../src/types/index.ts';

// ─── Helpers ──────────────────────────────────────────────────────────

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Import', exact: true });
const errorDialog = (page: Page) => page.getByRole('dialog', { name: 'Import Failed' });
const fileInput = (page: Page) => page.locator('input[type="file"]');
const cards = (page: Page) => page.locator('[data-testid="graph-card"] h3');

const jsonFile = (contents: unknown) => ({
  name: 'export.json',
  mimeType: 'application/json',
  buffer: Buffer.from(typeof contents === 'string' ? contents : JSON.stringify(contents)),
});

async function chooseFile(page: Page, contents: unknown) {
  await fileInput(page).setInputFiles(jsonFile(contents));
}

async function choose(page: Page, button: 'Add to my graphs' | 'Replace everything') {
  await dialog(page).getByRole('button', { name: button }).click();
  await expect(page.getByRole('heading', { name: 'My Graphs' })).toBeVisible();
}

async function openGraph(page: Page, name: string) {
  await page.getByTestId('graph-card').filter({ hasText: name }).first().click();
  await expect(page.getByRole('button', { name: 'Flip board' })).toBeVisible();
}

/** Reads everything the person has, through the app's own export. The editor must be open. */
async function exportAll(page: Page): Promise<Required<ExportData>> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  return JSON.parse(await readFile(await (await download).path(), 'utf-8'));
}

/** A graph without its IDs: the moves as a tree, with links written as the moves that lead there. */
function describeGraph(repertoire: Repertoire, { nodes, folders }: Required<ExportData>) {
  const byId = new Map(nodes.filter((n) => n.repertoireId === repertoire.id).map((n) => [n.id, n]));
  const line = (id: string | null): string => {
    if (id === null) return '';
    const node = byId.get(id)!;
    return `${line(node.parentId)} ${node.move ?? 'start'}`;
  };
  const describeNode = (id: string): unknown => {
    const { move, fen, comment, color, tags, arrows, highlightedSquares, transpositionEdges, childIds } = byId.get(id)!;
    return {
      move, fen, comment, color, tags, arrows, highlightedSquares,
      links: transpositionEdges.map((edge) => `${edge.move} to${line(edge.targetId)}`),
      children: childIds.map(describeNode),
    };
  };
  return {
    name: repertoire.name,
    side: repertoire.side,
    folder: folders.find((f) => f.id === repertoire.folderId)?.name ?? null,
    nodeCount: byId.size,
    moves: describeNode(repertoire.rootNodeId),
  };
}

const compareIds = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);

/** The same data with every list in a fixed order, for comparing two exports. */
function sorted({ version, repertoires, nodes, folders }: Required<ExportData>) {
  return {
    version,
    repertoires: [...repertoires].sort(compareIds),
    nodes: [...nodes].sort(compareIds),
    folders: [...folders].sort(compareIds),
  };
}

/** The part of `after` that was already in `before`, by ID. */
function alreadyIn(after: Required<ExportData>, before: Required<ExportData>) {
  const ids = new Set([...before.repertoires, ...before.nodes, ...before.folders].map((item) => item.id));
  const had = (item: { id: string }) => ids.has(item.id);
  return {
    version: after.version,
    repertoires: after.repertoires.filter(had),
    nodes: after.nodes.filter(had),
    folders: after.folders.filter(had),
  };
}

const BLANK = {
  comment: '', color: '#3f3f46', tags: [], childIds: [], transpositionEdges: [], arrows: [], highlightedSquares: [],
} satisfies Partial<RepertoireNode>;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** A coach's export: three graphs, one of them in a folder and with every kind of annotation. */
function coachExport(): Required<ExportData> {
  const folder: Folder = {
    id: 'coach-folder', name: 'Lessons', sortOrder: 1, collapsed: false, createdAt: 1000, updatedAt: 1000,
  };
  return {
    version: 3,
    repertoires: [
      // Exports are in ID order, so the one edited last isn't always first
      { id: 'coach-a', name: 'Queen pawn', side: 'white', rootNodeId: 'a0', folderId: null, createdAt: 1000, updatedAt: 2000 },
      { id: 'coach-b', name: 'Réti for Black', side: 'black', rootNodeId: 'b0', folderId: 'coach-folder', createdAt: 1000, updatedAt: 3000 },
      { id: 'coach-c', name: 'Empty board', side: 'white', rootNodeId: 'c0', folderId: null, createdAt: 1000, updatedAt: 4000 },
    ],
    nodes: [
      { ...BLANK, id: 'a0', repertoireId: 'coach-a', move: null, fen: START, parentId: null, childIds: ['a1'] },
      { ...BLANK, id: 'a1', repertoireId: 'coach-a', move: 'd4', fen: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1', parentId: 'a0' },
      // 1. Nf3 d5 2. d4, and 1. d4 d5 2. Nf3 goes back to it
      { ...BLANK, id: 'b0', repertoireId: 'coach-b', move: null, fen: START, parentId: null, childIds: ['b1', 'b4'], tags: ['Homework'] },
      {
        ...BLANK, id: 'b1', repertoireId: 'coach-b', move: 'Nf3', fen: 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1',
        parentId: 'b0', childIds: ['b2'], comment: 'Flexible. "Wait and see".', color: '#16a34a', tags: ['Main line', 'Quiet'],
        arrows: [{ startSquare: 'g1', endSquare: 'f3', color: 'green' }],
        highlightedSquares: [{ square: 'e5', color: 'red' }],
      },
      { ...BLANK, id: 'b2', repertoireId: 'coach-b', move: 'd5', fen: 'rnbqkbnr/ppp1pppp/8/3p4/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 2', parentId: 'b1', childIds: ['b3'] },
      { ...BLANK, id: 'b3', repertoireId: 'coach-b', move: 'd4', fen: 'rnbqkbnr/ppp1pppp/8/3p4/3P4/5N2/PPP1PPPP/RNBQKB1R b KQkq - 0 2', parentId: 'b2' },
      { ...BLANK, id: 'b4', repertoireId: 'coach-b', move: 'd4', fen: 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1', parentId: 'b0', childIds: ['b5'] },
      {
        ...BLANK, id: 'b5', repertoireId: 'coach-b', move: 'd5', fen: 'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2',
        parentId: 'b4', transpositionEdges: [{ targetId: 'b3', move: 'Nf3' }],
      },
      { ...BLANK, id: 'c0', repertoireId: 'coach-c', move: null, fen: START, parentId: null },
    ],
    folders: [folder],
  };
}

/** Starts with the two graphs of a first visit and a folder of the person's own, in the editor. */
test.beforeEach(async ({ page }) => {
  await page.goto('/repertoires');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('chess-graph');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  }));
  await page.reload();
  await page.getByTestId('new-folder-btn').click();
  await page.getByPlaceholder('Folder name...').fill('Lessons');
  await page.getByRole('button', { name: 'Create' }).click();
  await openGraph(page, 'My Initial Graph');
});

// ─── The question ─────────────────────────────────────────────────────

test('choosing a file asks what to do and changes nothing yet', async ({ page }) => {
  const before = await exportAll(page);
  await chooseFile(page, coachExport());

  await expect(dialog(page)).toContainText('This file has 3 graphs and 1 folder.');
  await expect(dialog(page)).toContainText('This deletes your 2 graphs and 1 folder.');
  await expect(dialog(page)).toContainText('This cannot be undone.');

  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  expect(await exportAll(page)).toEqual(before);
});

test('the dialog keeps up with changes made in another tab', async ({ page, context }) => {
  await chooseFile(page, coachExport());
  await expect(dialog(page)).toContainText('This deletes your 2 graphs and 1 folder.');

  const other = await context.newPage();
  await other.goto('/repertoires');
  await other.getByRole('button', { name: '+ New Graph' }).click();
  await other.getByPlaceholder('Graph name...').fill('From another tab');
  await other.getByRole('button', { name: 'Create' }).click();
  await expect(other.locator('header')).toContainText('From another tab');

  await expect(dialog(page)).toContainText('This deletes your 3 graphs and 1 folder.');
});

test('the dialog opens even if the graph was deleted in another tab', async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole('button', { name: 'Delete', exact: true }).click();
  await other.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(other.getByRole('heading', { name: 'My Graphs' })).toBeVisible();

  await chooseFile(page, coachExport());
  await expect(dialog(page)).toContainText('This deletes your 1 graph and 1 folder.');
  await choose(page, 'Add to my graphs');
  await expect(cards(page)).toHaveCount(4);
});

for (const [how, close] of [
  ['Cancel', (page: Page) => dialog(page).getByRole('button', { name: 'Cancel' }).click()],
  ['Escape', (page: Page) => page.keyboard.press('Escape')],
  ['a click outside', (page: Page) => page.mouse.click(5, 300)],
] as const) {
  test(`${how} closes the dialog, and the same file can be chosen again`, async ({ page }) => {
    const before = await exportAll(page);
    await chooseFile(page, coachExport());
    await expect(dialog(page)).toBeVisible();

    await close(page);
    await expect(dialog(page)).toHaveCount(0);
    expect(await exportAll(page)).toEqual(before);

    // Browsers only report a choice that differs from the input's current one
    await expect(fileInput(page)).toHaveValue('');
    await chooseFile(page, coachExport());
    await expect(dialog(page)).toBeVisible();
  });
}

test('keys pressed in the dialog do not reach the graph behind it', async ({ page }) => {
  await page.getByRole('link', { name: 'Back to all graphs' }).click();
  await openGraph(page, '1.e4 Repertoire');
  const fen = page.locator('aside').getByText(/ [wb] [KQkq-]+ /).first();
  const before = await fen.textContent();

  await chooseFile(page, coachExport());
  await expect(dialog(page)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(fen).toHaveText(before!);

  // Without the dialog, the same key does move the selection
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await expect(fen).not.toHaveText(before!);
});

test('a key pressed the moment the dialog shows does not reach the graph', async ({ page }) => {
  await page.getByRole('link', { name: 'Back to all graphs' }).click();
  await openGraph(page, '1.e4 Repertoire');
  const fen = page.locator('aside').getByText(/ [wb] [KQkq-]+ /).first();
  const before = await fen.textContent();

  // Runs as soon as the dialog is in the page, which is sooner than Playwright can press a key
  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      const dialog = document.querySelector('[role="dialog"]');
      if (!dialog) return;
      observer.disconnect();
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      document.body.dataset.keyPressed = 'true';
    }).observe(document.body, { childList: true, subtree: true });
  });
  await chooseFile(page, coachExport());
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-key-pressed', 'true');
  await page.waitForTimeout(300);
  await expect(fen).toHaveText(before!);
});

// ─── Add to my graphs ─────────────────────────────────────────────────

test('adding keeps the person\'s own graphs and brings in every graph from the file', async ({ page }) => {
  const before = await exportAll(page);
  const file = coachExport();
  await chooseFile(page, file);
  await choose(page, 'Add to my graphs');

  // The new folder comes after the person's own, even though the names match
  await expect(page.locator('[data-testid^="folder-section-"]')).toHaveText([
    /^Lessons0/, /^Lessons1.*Réti for Black/, /^Uncategorized4/,
  ]);
  await expect(page.getByTestId('folder-section-uncategorized').locator('h3')).toHaveText([
    'Empty board', 'Queen pawn', 'My Initial Graph', '1.e4 Repertoire',
  ]);

  await openGraph(page, 'Réti for Black');
  await expect(page.locator('[data-testid^="rf__node-"]')).toHaveCount(6);
  const after = await exportAll(page);

  expect(sorted(alreadyIn(after, before))).toEqual(sorted(before));
  const added = after.repertoires.filter((r) => !before.repertoires.some((b) => b.id === r.id));
  expect(added).toHaveLength(3);
  for (const original of file.repertoires) {
    const copy = added.find((r) => r.name === original.name)!;
    expect(describeGraph(copy, after)).toEqual(describeGraph(original, file));
  }
});

test('adding your own export twice makes separate copies', async ({ page }) => {
  const original = await exportAll(page);
  for (let i = 0; i < 2; i++) {
    await chooseFile(page, original);
    await choose(page, 'Add to my graphs');
    await openGraph(page, 'My Initial Graph');
  }
  const before = await exportAll(page);
  expect(before.repertoires).toHaveLength(6);
  expect(before.folders).toHaveLength(3);
  expect(before.nodes).toHaveLength(original.nodes.length * 3);
  expect(sorted(alreadyIn(before, original))).toEqual(sorted(original));

  // Play a move in the copy that is open
  const openId = page.url().split('/').pop()!;
  expect(original.repertoires.map((r) => r.id)).not.toContain(openId);
  const moveInput = page.getByTestId('move-input');
  await moveInput.fill('e4');
  await moveInput.press('Enter');
  await expect(page.locator('[data-testid^="rf__node-"]')).toHaveCount(2);

  await expect(async () => {
    const after = await exportAll(page);
    const others = (data: Required<ExportData>) => data.nodes.filter((n) => n.repertoireId !== openId).sort(compareIds);
    expect(after.nodes).toHaveLength(before.nodes.length + 1);
    expect(others(after)).toEqual(others(before));
  }).toPass();
});

test('a double click adds the file once', async ({ page }) => {
  await chooseFile(page, coachExport());
  await dialog(page).getByRole('button', { name: 'Add to my graphs' }).dblclick();
  await expect(dialog(page)).toHaveCount(0);

  await page.goto('/repertoires');
  await expect(cards(page)).toHaveCount(5);
});

// ─── Replace everything ───────────────────────────────────────────────

test('replacing leaves exactly what is in the file', async ({ page }) => {
  const file = coachExport();
  await chooseFile(page, file);
  await choose(page, 'Replace everything');
  await expect(cards(page)).toHaveText(['Réti for Black', 'Empty board', 'Queen pawn']);

  await openGraph(page, 'Queen pawn');
  expect(sorted(await exportAll(page))).toEqual(sorted(file));
});

// ─── Saving ───────────────────────────────────────────────────────────

for (const choice of ['Add to my graphs', 'Replace everything'] as const) {
  test(`when saving fails, "${choice}" changes nothing`, async ({ page }) => {
    const before = await exportAll(page);
    // Folders are only part of what is saved, so the rest must be taken back
    await page.evaluate(() => {
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (...args) {
        if (this.name === 'folders') throw new DOMException('Disk full', 'QuotaExceededError');
        return add.apply(this, args);
      };
    });
    await chooseFile(page, coachExport());
    await dialog(page).getByRole('button', { name: choice }).click();

    await expect(errorDialog(page)).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'OK' }).click();
    expect(await exportAll(page)).toEqual(before);
  });
}

test('keys and clicks outside while saving do not change the graph or close the dialog', async ({ page }) => {
  const nodes = page.locator('[data-testid^="rf__node-"]');
  await page.getByTestId('move-input').fill('e4');
  await page.getByTestId('move-input').press('Enter');
  await expect(nodes).toHaveCount(2);
  await chooseFile(page, coachExport());
  await expect(dialog(page)).toContainText('This deletes your 2 graphs');

  // Keep the database busy, so that saving has to wait as it would for a very big file
  await page.evaluate(() => new Promise<void>((resolve) => {
    const open = indexedDB.open('chess-graph');
    open.onsuccess = () => {
      const store = open.result.transaction(['nodes'], 'readwrite').objectStore('nodes');
      const w = window as unknown as { databaseIsBusy: boolean };
      w.databaseIsBusy = true;
      const stayBusy = () => {
        resolve();
        if (w.databaseIsBusy) store.count().onsuccess = stayBusy;
        else open.result.close();
      };
      stayBusy();
    };
  }));
  await dialog(page).getByRole('button', { name: 'Add to my graphs' }).click();
  await expect(dialog(page).getByRole('button', { name: 'Cancel' })).toBeDisabled();

  // Shortly after a button is disabled, the browser takes the focus off it
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 300);
  await page.waitForTimeout(200);
  await expect(dialog(page)).toBeVisible();
  await expect(nodes).toHaveCount(2);

  await page.evaluate(() => { (window as unknown as { databaseIsBusy: boolean }).databaseIsBusy = false; });
  await expect(page.getByRole('heading', { name: 'My Graphs' })).toBeVisible();
  await expect(cards(page)).toHaveCount(5);
});

// ─── Files that can't be imported ─────────────────────────────────────

test('a file with no graphs is rejected and nothing is deleted', async ({ page }) => {
  const before = await exportAll(page);
  await chooseFile(page, { version: 3, repertoires: [], nodes: [] });

  await expect(errorDialog(page)).toContainText('This file has no graphs.');
  await expect(dialog(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'OK' }).click();
  expect(await exportAll(page)).toEqual(before);
});

const repeatedNode = coachExport();
repeatedNode.nodes.push(repeatedNode.nodes[0]);

for (const [what, contents] of [
  ['that is not JSON', 'not valid json!!!'],
  ['with a repeated node ID', repeatedNode],
  ['with a folder that has no ID', { ...coachExport(), folders: [{ name: 'Lessons' }] }],
] as const) {
  test(`a file ${what} is rejected before the question`, async ({ page }) => {
    const before = await exportAll(page);
    await chooseFile(page, contents);

    await expect(errorDialog(page)).toContainText('Please check the file format.');
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'OK' }).click();
    expect(await exportAll(page)).toEqual(before);
  });
}

// ─── Phones ───────────────────────────────────────────────────────────

test.describe('on a 320px wide phone', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('the whole dialog fits and adding works from the menu', async ({ page }) => {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Graph actions' }).click();
    await page.getByRole('menuitem', { name: 'Import', exact: true }).click();
    await (await chooser).setFiles(jsonFile(coachExport()));

    await expect(dialog(page)).toBeInViewport({ ratio: 1 });
    for (const name of ['Add to my graphs', 'Replace everything', 'Cancel']) {
      await expect(dialog(page).getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    }
    expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    await choose(page, 'Add to my graphs');
    await expect(cards(page)).toHaveCount(5);
  });
});
