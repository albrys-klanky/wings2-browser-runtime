#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"
OUT_DIR="${OUT_DIR:-.playwright-cli}"
STEP="${STEP:-all}"
mkdir -p "$OUT_DIR"

if [[ "$STEP" == "all" || "$STEP" == "5" ]]; then
  trap 'playwright-cli close >/dev/null 2>&1 || true' EXIT
fi

run_step() {
  [[ "$STEP" == "all" || "$STEP" == "$1" ]]
}

if run_step 1; then
echo "=== [1/5] Opening Wings 2 Web Shell at $BASE_URL (1440x900) ==="
playwright-cli open "$BASE_URL" --browser=chromium >/dev/null
playwright-cli resize 1440 900 >/dev/null

# Verify title screen state, zero scroll overflow, and primary start CTA
playwright-cli run-code "async (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.waitForSelector('[data-start=\"true\"]', { timeout: 10000 });
  const check = await page.evaluate(() => ({
    state: document.body.dataset.state,
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    scrollH: document.documentElement.scrollHeight,
    clientH: document.documentElement.clientHeight,
    caps: window.__wings2App?.getCapabilities(),
  }));
  console.log('TITLE_CHECK=' + JSON.stringify(check));
  if (check.state !== 'title') throw new Error('Expected title state, got ' + check.state);
  if (check.scrollW > check.clientW || check.scrollH > check.clientH) {
    throw new Error('Title screen overflows viewport: ' + JSON.stringify(check));
  }
  if (!check.caps?.webAssembly || !check.caps?.webgl2) {
    throw new Error('Browser missing required WASM/WebGL2 capabilities');
  }
  if (errors.length > 0) throw new Error('Title screen console errors: ' + errors.join('; '));
}"
playwright-cli screenshot --filename="$OUT_DIR/e2e-01-title.png" >/dev/null
fi

if run_step 2; then
echo "=== [2/5] Launching native Wings 2 binary & waiting for event_loop() ==="
playwright-cli run-code "async (page) => {
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  const t0 = Date.now();
  await page.click('[data-start=\"true\"]');
  await page.waitForSelector('[data-testid=\"wings2-runtime-frame\"]', { timeout: 10000 });

  // Wait until genuine Wings 2 event_loop() reaches ready_menu
  await page.waitForFunction(() => {
    const t = window.__wings2App?.getTelemetry();
    return t && (t.phase === 'ready_menu' || t.phase === 'in_game');
  }, undefined, { timeout: 60000 });

  const bootElapsed = Date.now() - t0;
  // Let a few frames render in the animated main menu
  await page.waitForTimeout(1500);

  const info = await page.evaluate(() => ({
    state: document.body.dataset.state,
    telemetry: window.__wings2App?.getTelemetry(),
    perf: window.__wings2App?.getPerfSummary(),
  }));
  console.log('MENU_READY_MS=' + bootElapsed);
  console.log('MENU_INFO=' + JSON.stringify(info));

  if (info.state !== 'playing') throw new Error('Expected playing state once menu ready');
  if (bootElapsed > 55000) throw new Error('Boot exceeded 55s budget: ' + bootElapsed);
  if (!info.telemetry || info.telemetry.canvasWidth !== 800 || info.telemetry.canvasHeight !== 600) {
    throw new Error('Unexpected canvas resolution: ' + JSON.stringify(info.telemetry));
  }
  if (!info.telemetry.audioReady) {
    throw new Error('Audio subsystem did not report ready: ' + JSON.stringify(info.telemetry));
  }
  if (consoleErrors.length > 0) throw new Error('Errors during boot: ' + consoleErrors.join('; '));
}"
playwright-cli screenshot --filename="$OUT_DIR/e2e-02-menu.png" >/dev/null
fi

if run_step 3; then
echo "=== [3/5] Verifying Controls & Diagnostics drawers (live native stdout.txt) ==="
playwright-cli run-code "async (page) => {
  await page.getByRole('button', { name: 'Управление и горячие клавиши' }).click();
  await page.waitForSelector('role=dialog[name=\"Управление Wings 2\"]', { timeout: 5000 });
  await page.getByRole('button', { name: 'Закрыть справку по управлению' }).click();

  await page.getByRole('button', { name: 'Производительность и диагностика' }).click();
  await page.waitForSelector('role=dialog[name=\"Производительность и диагностика\"]', { timeout: 5000 });
  await page.waitForTimeout(600);
  const diagText = await page.locator('role=dialog').innerText();
  if (!diagText.includes('event_loop()')) {
    throw new Error('Diagnostics drawer missing native Wings 2 stdout.txt event_loop() marker');
  }
  console.log('DIAG_VERIFIED=true');
}"
playwright-cli screenshot --filename="$OUT_DIR/e2e-03-diagnostics.png" >/dev/null

playwright-cli run-code "async (page) => {
  await page.getByRole('button', { name: 'Закрыть панель метрик' }).click();
  await page.waitForTimeout(200);
}"
fi

if run_step 4; then
echo "=== [4/5] Starting live Wings 2 match, toggling F5 FPS, flying & shooting ==="
playwright-cli run-code "async (page) => {
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  // Toggle native FPS counter via shell button
  await page.getByRole('button', { name: 'Переключить счётчик FPS в игре (F5)' }).click();
  await page.waitForTimeout(400);

  // Locate the inner Wings 2 canvas inside the iframe and click 'Play' (centered at ~50%, ~56.3% of 800x600)
  const frame = page.frameLocator('[data-testid=\"wings2-runtime-frame\"]');
  const canvas = frame.locator('#canvas');
  const box = await canvas.boundingBox();
  if (!box || box.width < 400 || box.height < 300) {
    throw new Error('Invalid inner Wings 2 canvas bounding box: ' + JSON.stringify(box));
  }

  // Click Play in the original Wings 2 menu (top-left metallic panel: x=10.5%, y=13.5% of 800x600)
  await page.mouse.move(box.x + box.width * 0.105, box.y + box.height * 0.135);
  await page.waitForTimeout(250);
  await page.mouse.down();
  await page.waitForTimeout(90);
  await page.mouse.up();

  // Wait for genuine Wings 2 level load (Game initialized / end - start_game())
  await page.waitForFunction(() => {
    const t = window.__wings2App?.getTelemetry();
    return t && t.phase === 'in_game';
  }, undefined, { timeout: 45000 });

  // Fly P1 & P2 ships and fire weapons to test live input & frame pacing
  await page.waitForTimeout(500);
  await page.keyboard.down('ArrowUp');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('w');
  await page.waitForTimeout(900);
  await page.keyboard.down('ShiftRight');
  await page.keyboard.down('q');
  await page.waitForTimeout(600);
  await page.keyboard.up('ShiftRight');
  await page.keyboard.up('q');
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('w');
  await page.waitForTimeout(800);

  const gameResult = await page.evaluate(() => ({
    telemetry: window.__wings2App?.getTelemetry(),
    perf: window.__wings2App?.getPerfSummary(),
  }));
  console.log('GAMEPLAY_METRICS=' + JSON.stringify(gameResult));

  if (gameResult.telemetry?.phase !== 'in_game') {
    throw new Error('Expected in_game phase, got ' + JSON.stringify(gameResult.telemetry));
  }
  if ((gameResult.perf?.avgPresentFps ?? 0) < 5) {
    throw new Error('Presented FPS unexpectedly low: ' + JSON.stringify(gameResult.perf));
  }
  if (consoleErrors.length > 0) {
    throw new Error('Console errors during gameplay: ' + consoleErrors.join('; '));
  }
}"
playwright-cli screenshot --filename="$OUT_DIR/e2e-04-gameplay.png" >/dev/null
fi

if run_step 5; then
echo "=== [5/5] Verifying ST-JIT fallback when IndexedDB is blocked (third-party iframe SecurityError) ==="
playwright-cli open "about:blank" --browser=chromium >/dev/null
playwright-cli resize 1440 900 >/dev/null
playwright-cli run-code "async (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() { throw new DOMException('The user denied permission to access the database.', 'SecurityError'); }
    });
  });
  await page.goto('$BASE_URL/?autostart=1&mode=st-jit&storage=indexeddb');
  await page.waitForFunction(() => {
    const t = window.__wings2App?.getTelemetry();
    return t && t.runtimeMode === 'st-jit' && (t.phase === 'ready_menu' || t.phase === 'in_game');
  }, undefined, { timeout: 60000 });
  const stInfo = await page.evaluate(() => window.__wings2App?.getTelemetry());
  console.log('ST_JIT_NO_IDB_CHECK=' + JSON.stringify(stInfo));
  if (stInfo?.runtimeMode !== 'st-jit') {
    throw new Error('Expected st-jit runtimeMode');
  }
  if (errors.length > 0) {
    throw new Error('Unexpected console errors with blocked IndexedDB: ' + errors.join('; '));
  }
}"
fi

echo "ALL E2E FUNCTIONALITY & PERFORMANCE CHECKS PASSED!"
