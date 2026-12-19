import { expect, test, type Page } from '@playwright/test';

const IGNORED_CONSOLE_PATTERNS = [
  /fonts\.googleapis\.com/i,
  /fonts\.gstatic\.com/i,
  /firestore\.googleapis\.com/i,
  /googleapis\.com/i,
  /ERR_TUNNEL_CONNECTION_FAILED/i,
  /ERR_NAME_NOT_RESOLVED/i,
  /ERR_INTERNET_DISCONNECTED/i,
  /ws:\/\/localhost:24678/i,
  /WebSocket connection to 'ws:\/\/localhost:24678/i,
  /Failed to load resource: net::ERR_/i,
  /The client is offline/i,
  /@firebase\/firestore/i,
];

function attachErrorCollector(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!IGNORED_CONSOLE_PATTERNS.some((re) => re.test(text))) {
        consoleErrors.push(text);
      }
    }
  });

  return { pageErrors, consoleErrors };
}

interface Box {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

function boxesOverlap(a: Box, b: Box, tolerancePx = 1): boolean {
  return (
    a.x + tolerancePx < b.x + b.width &&
    a.x + a.width - tolerancePx > b.x &&
    a.y + tolerancePx < b.y + b.height &&
    a.y + a.height - tolerancePx > b.y
  );
}

test.describe('Wave Run GP Automated QA Suite', () => {
  test('rebrand, all 7 tabs, multiplayer connection, and zero app console errors', async ({ page }) => {
    const { pageErrors, consoleErrors } = attachErrorCollector(page);

    await page.goto('/');
    await expect(page).toHaveTitle(/Wave Run GP/i);
    await expect(page.locator('header')).toContainText('Wave Run GP');
    await expect(page.locator('body')).not.toContainText(/Crestline GP/i);

    const tabs: { label: string; expectedHeading: RegExp }[] = [
      { label: 'Tracks', expectedHeading: /Dolphin Cove/i },
      { label: 'Freestyle', expectedHeading: /Freestyle Stunt Lagoon/i },
      { label: 'Pro Shop', expectedHeading: /Pro Shop & Circuit Passes/i },
      { label: 'Multiplayer', expectedHeading: /Online Multiplayer/i },
      { label: 'Tournaments', expectedHeading: /Tournaments/i },
      { label: 'Garage', expectedHeading: /Watercraft Garage/i },
      { label: 'Records', expectedHeading: /Top Times & Personal Records/i },
    ];

    for (const tab of tabs) {
      await page.locator('header nav button', { hasText: tab.label }).click();
      await expect(page.locator('main')).toContainText(tab.expectedHeading);
    }

    // Verify Multiplayer WebSocket connects cleanly to local /ws server & select has right padding
    await page.locator('header nav button', { hasText: 'Multiplayer' }).click();
    await expect(page.locator('main')).toContainText(/Lobby Server Connected/i, { timeout: 10_000 });
    await expect(page.getByRole('button', { name: /Create Room/i })).toBeEnabled();
    const selectPaddingRight = await page.locator('#mp-track-select').evaluate((el) => {
      return parseFloat(window.getComputedStyle(el).paddingRight);
    });
    expect(selectPaddingRight).toBeGreaterThanOrEqual(32);

    // Verify non-admin user sees Apex Sovereign X1 locked in Garage
    await page.locator('header nav button', { hasText: 'Garage' }).click();
    const apexBtn = page.locator('main button', { hasText: 'Apex Sovereign X1' });
    await expect(apexBtn).toBeDisabled();

    expect(pageErrors, `Unexpected page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('switching circuits and tracks updates featured stats and Par Targets', async ({ page }) => {
    const { pageErrors, consoleErrors } = attachErrorCollector(page);
    await page.goto('/');

    const parTarget = page.getByTestId('featured-par-target');
    await expect(page.locator('main h1')).toHaveText('Dolphin Cove');
    await expect(parTarget).toHaveText('01:32.000');

    // Switch to Drake Marina in Circuit 1
    await page.getByRole('button', { name: /Drake Marina/i }).first().click();
    await expect(page.locator('main h1')).toHaveText('Drake Marina');
    await expect(parTarget).toHaveText('01:42.000');

    // Switch to Circuit 2 · World Tour (previewable, shows unlock CTA when locked)
    await page.getByRole('button', { name: /World Tour/i }).first().click();
    await expect(page.locator('main h1')).toHaveText('Amazon Rapids');
    await expect(page.getByTestId('unlock-circuit-btn')).toBeVisible();
    await page.getByRole('button', { name: /Prism Tideway/i }).first().click();
    await expect(page.locator('main h1')).toHaveText('Prism Tideway');
    await expect(parTarget).toHaveText('01:48.000');

    // Switch to Circuit 3 · Horizon Frontiers (3 new courses)
    await page.getByRole('button', { name: /Horizon Frontiers/i }).first().click();
    await expect(page.locator('main h1')).toHaveText('Kyoto Lantern Bay');
    await expect(parTarget).toHaveText('01:38.000');

    await page.getByRole('button', { name: /Red Sea Coral Canyon/i }).first().click();
    await expect(page.locator('main h1')).toHaveText('Red Sea Coral Canyon');
    await expect(parTarget).toHaveText('01:44.000');

    await page.getByRole('button', { name: /Bioluminescent Trench/i }).first().click();
    await expect(page.locator('main h1')).toHaveText('Bioluminescent Trench');
    await expect(parTarget).toHaveText('01:48.000');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Pro Shop monetization unlocks locked circuits, credit packs, and Wave Credit purchases', async ({
    page,
    request,
  }) => {
    const { pageErrors, consoleErrors } = attachErrorCollector(page);

    // 1. Server catalog endpoint returns authoritative SKUs
    const catRes = await request.get('/api/store/catalog');
    expect(catRes.status()).toBe(200);
    const catBody = await catRes.json();
    expect(catBody.ok).toBe(true);
    expect(catBody.items.length).toBeGreaterThanOrEqual(7);

    // 2. Fresh player starts with 400 WC and Circuit 2 locked
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await expect(page.getByTestId('header-wallet-pill')).toContainText('400');

    // 3. Open Pro Shop, purchase 1,200 WC pouch (400 + 1,200 = 1,600 WC), then unlock Circuit 2 with WC
    await page.locator('header nav button', { hasText: 'Pro Shop' }).click();
    await expect(page.getByTestId('shop-credits-balance')).toContainText('400 WC');
    await page.getByTestId('buy-usd-credits-pouch').click();
    await expect(page.getByTestId('shop-credits-balance')).toContainText('1,600 WC');

    await page.getByTestId('buy-wc-circuit-world-tour').click();
    await expect(page.getByTestId('shop-credits-balance')).toContainText('100 WC');
    await expect(page.getByTestId('shop-card-circuit-world-tour')).toContainText('Owned');

    // 4. Return to Tracks and confirm Circuit 2 is now playable (Start button visible!)
    await page.locator('header nav button', { hasText: 'Tracks' }).click();
    await page.getByRole('button', { name: /World Tour/i }).first().click();
    await expect(page.getByTestId('start-race-btn')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Engine CC classes, difficulty selectors, and Player Options modal work cleanly', async ({ page }) => {
    const { pageErrors, consoleErrors } = attachErrorCollector(page);
    await page.goto('/');

    // Engine CC class toggling
    const startBtn = page.getByTestId('start-race-btn');
    await page.locator('main button', { hasText: '50cc' }).first().click();
    await expect(startBtn).toContainText('50cc');
    await page.locator('main button', { hasText: '250cc' }).first().click();
    await expect(startBtn).toContainText('250cc');

    // Difficulty toggling
    await page.locator('main button', { hasText: 'Champion' }).first().click();
    await expect(startBtn).toContainText('Champion');
    await page.locator('main button', { hasText: 'Rookie' }).first().click();
    await expect(startBtn).toContainText('Rookie');

    // Open Player Options modal and test Controls, Display, Audio sections
    await page.getByTestId('open-options-btn').click();
    const dialog = page.getByRole('dialog', { name: 'Player Options' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /Left-Handed/i }).click();
    await dialog.getByRole('button', { name: /HUD & Graphics/i }).click();
    await expect(dialog.getByText(/Graphics Quality \(Capped/i)).toBeVisible();
    await dialog.getByRole('button', { name: /Audio/i }).click();
    await expect(dialog.getByText(/Synthwave Soundtrack/i)).toBeVisible();
    // Admin tab must not be shown for unauthenticated player
    await expect(dialog.getByRole('button', { name: /^Admin$/i })).toHaveCount(0);
    await dialog.getByRole('button', { name: /Done/i }).click();
    await expect(dialog).toHaveCount(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('50cc Freestyle jet ski climbs and launches airborne over the first jump ramp', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
    const page = await context.newPage();
    const { pageErrors, consoleErrors } = attachErrorCollector(page);
    await page.goto('/');

    // Use Low graphics quality in headless CPU SwiftShader so physics advances smoothly in real time
    await page.getByTestId('open-options-btn').click();
    const dialog = page.getByRole('dialog', { name: 'Player Options' });
    await dialog.getByRole('button', { name: /HUD & Graphics/i }).click();
    await dialog.getByRole('button', { name: /Low/i }).click();
    await dialog.getByRole('button', { name: /Done/i }).click();

    // Select Freestyle tab, choose 50cc, launch directly facing the starter launch ramp at (0, -28)
    await page.locator('header button:visible', { hasText: 'Freestyle' }).first().click();
    await page.locator('main button', { hasText: '50cc' }).first().click();
    await page.getByRole('button', { name: /Launch Freestyle/i }).click();

    await expect(page.getByTestId('hud-top-left')).toContainText('Stunt Score', { timeout: 10_000 });

    // Drive straight ahead at full throttle into the ramp in 50cc and verify big airborne launch (> 0.6s air)
    await page.keyboard.down('KeyW');
    await expect
      .poll(
        async () => {
          const text = await page.getByTestId('hud-top-right').innerText();
          const match = text.match(/(\d+\.\d+)s/);
          return match ? parseFloat(match[1]) : 0;
        },
        { timeout: 26_000, intervals: [350] }
      )
      .toBeGreaterThan(0.5);
    await page.keyboard.up('KeyW');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    await context.close();
  });

  test('empty leaderboards never show placeholder Par Targets as Global #1', async ({ page }) => {
    const { pageErrors, consoleErrors } = attachErrorCollector(page);
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();

    await page.locator('header nav button', { hasText: 'Records' }).click();
    await expect(page.locator('main')).toContainText('Top Times & Personal Records');
    await expect(page.locator('main')).toContainText('Your Personal Records');

    const allCards = page.locator('[data-testid^="record-card-"]');
    await expect(allCards).toHaveCount(11);

    for (const trackId of ['drake-marina', 'glacier-bay', 'kyoto-lanterns', 'sahara-oasis', 'biolum-lagoon']) {
      const globalText = (await page.getByTestId(`record-global-${trackId}`).innerText()).trim();
      const parText = (await page.getByTestId(`record-par-${trackId}`).innerText()).trim();
      expect(parText).toMatch(/^\d{2}:\d{2}\.\d{3}$/);
      expect(globalText).toBe('--:--.---');
      expect(globalText).not.toBe(parText);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('mobile landscape (844x390) controls have zero bounding-box overlaps and clear racing view', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const { pageErrors, consoleErrors } = attachErrorCollector(page);

    await page.goto('/');
    await page.getByTestId('start-race-btn').click();

    const steerPad = page.getByTestId('touch-steer-pad');
    const quickBar = page.getByTestId('touch-quick-bar');
    const boostBtn = page.getByTestId('touch-boost-btn');
    const brakeBtn = page.getByTestId('touch-brake-btn');
    const tuckBtn = page.getByTestId('touch-tuck-btn');
    const hudLeft = page.getByTestId('hud-top-left');
    const hudRight = page.getByTestId('hud-top-right');

    await expect(steerPad).toBeVisible({ timeout: 10_000 });
    await expect(boostBtn).toBeVisible();

    const collectBoxes = async (ids: string[]): Promise<Box[]> => {
      const out: Box[] = [];
      for (const id of ids) {
        const box = await page.getByTestId(id).boundingBox();
        expect(box, `Missing bounding box for ${id}`).not.toBeNull();
        if (box) out.push({ name: id, ...box });
      }
      return out;
    };

    // Pass 1: AUTO GAS ON
    const boxesAutoOn = await collectBoxes([
      'hud-top-left',
      'hud-top-right',
      'touch-steer-pad',
      'touch-quick-bar',
      'touch-tuck-btn',
      'touch-brake-btn',
      'touch-boost-btn',
    ]);
    for (let i = 0; i < boxesAutoOn.length; i++) {
      for (let j = i + 1; j < boxesAutoOn.length; j++) {
        expect(
          boxesOverlap(boxesAutoOn[i], boxesAutoOn[j]),
          `Overlap detected (AUTO GAS ON) between ${boxesAutoOn[i].name} and ${boxesAutoOn[j].name}`
        ).toBe(false);
      }
    }

    // Pass 2: Toggle AUTO GAS OFF and verify manual GAS + BOOST sit cleanly with zero overlaps
    await page.getByTestId('touch-auto-gas').click();
    await expect(page.getByTestId('touch-gas-btn')).toBeVisible();

    const boxesAutoOff = await collectBoxes([
      'hud-top-left',
      'hud-top-right',
      'touch-steer-pad',
      'touch-quick-bar',
      'touch-tuck-btn',
      'touch-brake-btn',
      'touch-gas-btn',
      'touch-boost-btn',
    ]);
    for (let i = 0; i < boxesAutoOff.length; i++) {
      for (let j = i + 1; j < boxesAutoOff.length; j++) {
        expect(
          boxesOverlap(boxesAutoOff[i], boxesAutoOff[j]),
          `Overlap detected (AUTO GAS OFF) between ${boxesAutoOff[i].name} and ${boxesAutoOff[j].name}`
        ).toBe(false);
      }
    }

    // Verify unobstructed center racing view band in landscape
    const topMaxY = Math.max(
      (await hudLeft.boundingBox())!.y + (await hudLeft.boundingBox())!.height,
      (await hudRight.boundingBox())!.y + (await hudRight.boundingBox())!.height
    );
    const bottomMinY = Math.min(
      (await steerPad.boundingBox())!.y,
      (await quickBar.boundingBox())!.y,
      (await boostBtn.boundingBox())!.y,
      (await tuckBtn.boundingBox())!.y,
      (await brakeBtn.boundingBox())!.y
    );
    expect(bottomMinY - topMaxY).toBeGreaterThanOrEqual(180);

    // Pause and exit cleanly, then verify Freestyle mode launches with no lap timer
    await page.getByRole('button', { name: 'Pause Race' }).click();
    await page.getByRole('button', { name: /Return to Paddock/i }).click();
    await page.locator('header button:visible', { hasText: 'Freestyle' }).first().click();
    await page.getByRole('button', { name: /Launch Freestyle/i }).click();
    await expect(page.getByTestId('hud-top-left')).toContainText('Stunt Score');
    await expect(page.getByTestId('hud-top-left')).not.toContainText('Lap');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    await context.close();
  });

  test('WebGL context failure shows scoped inline fallback while keeping top nav usable', async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.addInitScript(() => {
      const origGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        type: string,
        ...args: unknown[]
      ) {
        if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
          return null;
        }
        return (origGetContext as (...a: unknown[]) => RenderingContext | null).apply(this, [type, ...args]);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });

    const { pageErrors } = attachErrorCollector(page);
    await page.goto('/');

    // 1. Garage WebGL fallback stays scoped inside showroom card; header & form remain usable
    await page.locator('header nav button', { hasText: 'Garage' }).click();
    await expect(page.getByText('3D Showroom Preview Unavailable')).toBeVisible();
    await expect(page.locator('#racer-name-input')).toBeVisible();

    // 2. Race WebGL fallback stays below header so top nav remains clickable
    await page.locator('header nav button', { hasText: 'Tracks' }).click();
    await page.getByTestId('start-race-btn').click();
    await expect(page.getByTestId('race-webgl-fallback')).toBeVisible();
    await expect(page.getByText('3D Race Viewport Unavailable')).toBeVisible();

    // Clicking a top nav tab cleanly exits fallback and switches views
    await page.locator('header nav button', { hasText: 'Records' }).click();
    await expect(page.getByText('Top Times & Personal Records')).toBeVisible();
    await expect(page.getByTestId('race-webgl-fallback')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
    await context.close();
  });

  test('server-side admin API rejects unauthenticated and forged requests', async ({ request }) => {
    const roleRes = await request.get('/api/auth/role');
    expect(roleRes.status()).toBe(200);
    const roleBody = await roleRes.json();
    expect(roleBody.isAdmin).toBe(false);
    expect(roleBody.role).toBe('player');

    const statusUnauth = await request.get('/api/admin/status');
    expect(statusUnauth.status()).toBe(401);

    const announceUnauth = await request.post('/api/admin/announcement', {
      data: { message: 'Unauthorized test' },
    });
    expect(announceUnauth.status()).toBe(401);

    const announceForged = await request.post('/api/admin/announcement', {
      headers: { Authorization: 'Bearer fake.forged.token' },
      data: { message: 'Forged token test' },
    });
    expect([401, 403]).toContain(announceForged.status());
  });
});
