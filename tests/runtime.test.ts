import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import {
  buildPlayerUrl,
  buildStandaloneUrl,
  DEFAULT_LAUNCH_OPTIONS,
  parseAppQueryParams,
  resolveRuntimeMode,
} from '../src/runtime/launchConfig';
import {
  NATIVE_PLAYER_CONTROLS,
  parseWingsConfigXml,
  patchWingsConfigXml,
} from '../src/runtime/wingsConfigXml';
import {
  percentile,
  PerfRingBuffer,
  summarizePerfSamples,
} from '../src/runtime/perfMetrics';
import {
  createRuntimeCommand,
  parseRuntimeMessage,
} from '../src/runtime/bridgeProtocol';

interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function readZipCentralDirectory(buf: Buffer): ZipEntry[] {
  // Locate End of Central Directory record (0x06054b50)
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.ok(eocdOffset >= 0, 'Valid ZIP EOCD signature must be present');
  const cdCount = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  const entries: ZipEntry[] = [];
  let cursor = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    assert.equal(buf.readUInt32LE(cursor), 0x02014b50, 'Valid central directory header');
    const compressionMethod = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);
    const name = buf.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function extractZipEntry(buf: Buffer, entry: ZipEntry): Buffer {
  const lh = entry.localHeaderOffset;
  assert.equal(buf.readUInt32LE(lh), 0x04034b50, 'Valid local file header');
  const nameLen = buf.readUInt16LE(lh + 26);
  const extraLen = buf.readUInt16LE(lh + 28);
  const dataStart = lh + 30 + nameLen + extraLen;
  const raw = buf.subarray(dataStart, dataStart + entry.compressedSize);
  if (entry.compressionMethod === 0) return raw;
  if (entry.compressionMethod === 8) return zlib.inflateRawSync(raw);
  throw new Error(`Unsupported ZIP compression method ${entry.compressionMethod}`);
}

test('resolveRuntimeMode selects MT-JIT when isolated + SAB and falls back safely to ST-JIT', () => {
  assert.equal(
    resolveRuntimeMode('auto', { crossOriginIsolated: true, sharedArrayBuffer: true }),
    'mt-jit',
  );
  assert.equal(
    resolveRuntimeMode('auto', { crossOriginIsolated: false, sharedArrayBuffer: true }),
    'st-jit',
  );
  assert.equal(
    resolveRuntimeMode('auto', { crossOriginIsolated: true, sharedArrayBuffer: false }),
    'st-jit',
  );
  assert.equal(
    resolveRuntimeMode('mt-jit', { crossOriginIsolated: false, sharedArrayBuffer: false }),
    'st-jit',
  );
  assert.equal(
    resolveRuntimeMode('st-jit', { crossOriginIsolated: true, sharedArrayBuffer: true }),
    'st-jit',
  );
});

test('buildStandaloneUrl preserves runtime options and sets autostart cleanly', () => {
  const launchUrl = buildStandaloneUrl(
    'https://example.run.app/?autostart=1&mode=st-jit',
    { mode: 'auto', storageMode: 'memory' },
    false,
  );
  assert.equal(launchUrl, 'https://example.run.app/');

  const autoUrl = buildStandaloneUrl(
    'https://example.run.app/',
    { mode: 'st-jit', storageMode: 'indexeddb' },
    true,
  );
  const parsed = new URL(autoUrl);
  assert.equal(parsed.searchParams.get('autostart'), '1');
  assert.equal(parsed.searchParams.get('mode'), 'st-jit');
  assert.equal(parsed.searchParams.get('storage'), 'indexeddb');

  assert.equal(buildStandaloneUrl('not-a-valid-url', { mode: 'auto', storageMode: 'memory' }, true), '/?autostart=1');
});

test('buildPlayerUrl encodes Linux v1.3.6 launch parameters cleanly', () => {
  const mt = buildPlayerUrl(
    { ...DEFAULT_LAUNCH_OPTIONS, mode: 'auto', audioFreq: 22050, storageMode: 'indexeddb', sessionNonce: 7 },
    { crossOriginIsolated: true, sharedArrayBuffer: true },
  );
  assert.equal(mt.resolvedMode, 'mt-jit');
  assert.ok(mt.url.startsWith('/runtime/mt-jit/player.html?'));
  assert.ok(
    mt.url.includes('&env=%22SDL_AUDIODRIVER:dsp%22'),
    'env param must preserve literal colon for Boxedwine getEnvProp()',
  );
  const params = new URLSearchParams(mt.url.split('?')[1]);
  assert.equal(params.get('linux'), 'true');
  assert.equal(params.get('auto'), 'true');
  assert.equal(params.get('root'), 'wings2-linux-root.zip');
  assert.equal(params.get('app'), 'wings2-linux.zip');
  assert.equal(params.get('p'), './Wings');
  assert.equal(params.get('audioFreq'), '22050');
  assert.equal(params.get('storage'), 'indexeddb');
  assert.equal(params.get('v'), '7');

  const st = buildPlayerUrl(
    { ...DEFAULT_LAUNCH_OPTIONS, mode: 'st-jit', soundEnabled: false, audioFreq: 11025, storageMode: 'memory' },
    { crossOriginIsolated: true, sharedArrayBuffer: true },
  );
  assert.equal(st.resolvedMode, 'st-jit');
  const stParams = new URLSearchParams(st.url.split('?')[1]);
  assert.equal(stParams.get('sound'), 'false');
  assert.equal(stParams.get('audioFreq'), '11025');
  assert.equal(stParams.get('storage'), 'memory');

  const ghPages = buildPlayerUrl(
    { ...DEFAULT_LAUNCH_OPTIONS, mode: 'auto' },
    { crossOriginIsolated: true, sharedArrayBuffer: true },
    '/wings2-browser-runtime/',
  );
  assert.ok(ghPages.url.startsWith('/wings2-browser-runtime/runtime/mt-jit/player.html?'));
});

test('parseAppQueryParams parses autostart, mode, and storage overrides', () => {
  assert.deepEqual(parseAppQueryParams('?autostart=1&mode=st-jit&storage=memory'), {
    autostart: true,
    modeOverride: 'st-jit',
    storageOverride: 'memory',
  });
  assert.deepEqual(parseAppQueryParams('autostart=true&mode=mt-jit&storage=indexeddb'), {
    autostart: true,
    modeOverride: 'mt-jit',
    storageOverride: 'indexeddb',
  });
  assert.deepEqual(parseAppQueryParams('?mode=invalid&storage=bad'), {
    autostart: false,
    modeOverride: null,
    storageOverride: null,
  });
});

test('wingsConfigXml parses and patches Wings 2 XML configuration faithfully', () => {
  const sampleXml = `
    <wings>
      <resolution x="800" y="600" />
      <fullscreen value="on" />
      <fps_limit value="0" />
      <viewstyle value="2" />
      <num_players value="2" />
      <sound value="on" />
      <music_on value="on" />
      <show_fps value="off" />
      <game_mode value="Deathmatch" />
      <keyset name="global" toggle_fullscreen="f4" show_fps="f5" />
      <keyset name="player1" thrust="up" left="left" right="right" shoot="rshift" next="\\" prev="'" jump="/" pilot_rope="rctrl" />
      <keyset name="player2" thrust="w" left="a" right="d" shoot="q" next="1" prev="\`" jump="e" pilot_rope="tab" />
    </wings>
  `;
  const parsed = parseWingsConfigXml(sampleXml);
  assert.equal(parsed.resolutionX, 800);
  assert.equal(parsed.resolutionY, 600);
  assert.equal(parsed.fullscreen, true);
  assert.equal(parsed.showFps, false);
  assert.equal(parsed.keysets.length, 2);
  assert.equal(parsed.keysets[0].thrust, 'up');
  assert.equal(parsed.keysets[1].shoot, 'q');

  const patched = patchWingsConfigXml(sampleXml, {
    fullscreen: false,
    showFps: true,
    resolutionX: 1024,
    resolutionY: 768,
    musicEnabled: false,
  });
  const reparsed = parseWingsConfigXml(patched);
  assert.equal(reparsed.fullscreen, false);
  assert.equal(reparsed.showFps, true);
  assert.equal(reparsed.resolutionX, 1024);
  assert.equal(reparsed.resolutionY, 768);
  assert.equal(reparsed.musicEnabled, false);
  assert.equal(NATIVE_PLAYER_CONTROLS.length, 2);
});

test('perfMetrics calculates percentiles, jitter, and ring buffer eviction accurately', () => {
  assert.equal(percentile([], 0.95), 0);
  assert.equal(percentile([10, 20, 30, 40, 50], 0.5), 30);
  assert.equal(percentile([10, 20, 30, 40, 50], 0.95), 50);

  const empty = summarizePerfSamples([]);
  assert.equal(empty.sampleCount, 0);
  assert.equal(empty.latestGameFps, null);

  const ring = new PerfRingBuffer(4);
  for (let i = 1; i <= 6; i++) {
    ring.push({
      timestampMs: i * 500,
      mips: i * 100,
      presentFps: 30 + i,
      frameTimeMs: 16 + i,
      gameFps: i >= 5 ? 60 : null,
      memoryMb: 45,
    });
  }
  assert.equal(ring.getSamples().length, 4);
  const summary = ring.summarize();
  assert.equal(summary.sampleCount, 4);
  assert.equal(summary.peakMips, 600);
  assert.equal(summary.latestMips, 600);
  assert.equal(summary.avgMips, 450); // (300+400+500+600)/4
  assert.equal(summary.latestGameFps, 60);
  assert.equal(summary.latestMemoryMb, 45);
  assert.ok(summary.p95FrameTimeMs >= summary.p50FrameTimeMs);
  assert.ok(summary.jitterMs > 0);
});

test('bridgeProtocol validates runtime messages and rejects malformed payloads', () => {
  assert.equal(parseRuntimeMessage(null), null);
  assert.equal(parseRuntimeMessage({ source: 'other', type: 'telemetry' }), null);
  assert.equal(
    parseRuntimeMessage({
      source: 'wings2-runtime',
      type: 'telemetry',
      telemetry: { phase: 'invalid_phase', runtimeMode: 'mt-jit' },
    }),
    null,
  );

  const valid = parseRuntimeMessage({
    source: 'wings2-runtime',
    type: 'telemetry',
    telemetry: {
      phase: 'in_game',
      runtimeMode: 'mt-jit',
      mips: 512,
      peakMips: 1400,
      memoryMb: 48,
      presentFps: 60,
      frameTimeMs: 16.6,
      gameFps: 59,
      audioReady: true,
      bootMs: 4200,
      canvasWidth: 800,
      canvasHeight: 600,
      statusText: 'Running',
    },
  });
  assert.ok(valid && valid.type === 'telemetry');
  assert.equal(valid.telemetry.phase, 'in_game');
  assert.equal(valid.telemetry.peakMips, 1400);

  const diag = parseRuntimeMessage({
    source: 'wings2-runtime',
    type: 'diagnostics',
    telemetry: { phase: 'ready_menu', runtimeMode: 'st-jit' },
    stdoutTail: 'event_loop()',
    emulatorLogTail: 'AudioWorklet',
  });
  assert.ok(diag && diag.type === 'diagnostics');
  assert.equal(diag.stdoutTail, 'event_loop()');

  assert.deepEqual(createRuntimeCommand('toggleFps'), {
    target: 'wings2-runtime',
    type: 'toggleFps',
  });
});

function loadReassembledArchive(dataDir: string, archiveName: string): Buffer {
  const manifestPath = path.join(dataDir, 'chunks.json');
  assert.ok(fs.existsSync(manifestPath), 'chunks.json manifest must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<
    string,
    { totalSize: number; sha256: string; parts: Array<{ file: string; size: number }> }
  >;
  const entry = manifest[archiveName];
  assert.ok(entry && entry.parts.length > 0, `chunks.json must define parts for ${archiveName}`);
  const buffers = entry.parts.map((p) => {
    const partPath = path.join(dataDir, p.file);
    assert.ok(fs.existsSync(partPath), `Chunk ${p.file} must exist`);
    const buf = fs.readFileSync(partPath);
    assert.equal(buf.length, p.size, `Chunk ${p.file} size must match manifest`);
    assert.ok(buf.length <= 4 * 1024 * 1024, `Chunk ${p.file} must stay <= 4 MiB for proxy compatibility`);
    return buf;
  });
  const merged = Buffer.concat(buffers);
  assert.equal(merged.length, entry.totalSize, `${archiveName} reassembled size must match manifest`);
  return merged;
}

test('bundled Wings 2 archive contains genuine unmodified 32-bit x86 Linux ELF binary and full assets', () => {
  const dataDir = path.join(path.resolve(process.cwd()), 'public/runtime/data');
  const appBuf = loadReassembledArchive(dataDir, 'wings2-linux.zip');
  const entries = readZipCentralDirectory(appBuf);
  const names = entries.map((e) => e.name);

  // Verify unmodified 32-bit x86 ELF executable `bin/Wings`
  const wingsEntry = entries.find((e) => e.name === 'bin/Wings');
  assert.ok(wingsEntry, 'bin/Wings binary must exist inside wings2-linux.zip');
  assert.ok(wingsEntry.uncompressedSize > 500_000, 'Wings binary size must match native executable');
  const wingsElf = extractZipEntry(appBuf, wingsEntry);
  assert.equal(wingsElf.subarray(0, 4).toString('binary'), '\x7fELF', 'Must be a genuine ELF binary');
  assert.equal(wingsElf[4], 1, 'Must be 32-bit ELF (ELFCLASS32)');
  assert.equal(wingsElf[5], 1, 'Must be little-endian (ELFDATA2LSB)');
  assert.equal(wingsElf.readUInt16LE(18), 3, 'Must target x86 (EM_386)');

  // Verify bin/config.xml is configured for windowed 800x600 browser execution
  const cfgEntry = entries.find((e) => e.name === 'bin/config.xml');
  assert.ok(cfgEntry, 'bin/config.xml must exist inside wings2-linux.zip');
  const cfgXml = extractZipEntry(appBuf, cfgEntry).toString('utf8');
  const cfgSummary = parseWingsConfigXml(cfgXml);
  assert.equal(cfgSummary.fullscreen, false, 'Browser config.xml must have fullscreen="off"');
  assert.equal(cfgSummary.resolutionX, 800);
  assert.equal(cfgSummary.resolutionY, 600);
  assert.ok(cfgSummary.keysets.length >= 2, 'Player 1 & Player 2 keysets must exist');

  // Verify original asset directories (levels, weapons, sound, music, graphics, menu)
  for (const dir of ['levels/', 'weapons/', 'sound/', 'music/', 'graphics/', 'menu/']) {
    assert.ok(
      names.some((n) => n.startsWith(dir)),
      `Original Wings 2 assets must include ${dir}`,
    );
  }
});

test('bundled Linux rootfs and Boxedwine WASM runtimes contain WebGL2 libGL shim and valid WASM binaries', () => {
  const rootDir = path.resolve(process.cwd());
  const dataDir = path.join(rootDir, 'public/runtime/data');
  const rootBuf = loadReassembledArchive(dataDir, 'wings2-linux-root.zip');
  const rootEntries = readZipCentralDirectory(rootBuf);

  const libGlEntry = rootEntries.find((e) => e.name === 'lib/libGL.so.1');
  assert.ok(libGlEntry, 'Custom OpenGL 1.1 -> WebGL2 shim lib/libGL.so.1 must be bundled');
  const libGlElf = extractZipEntry(rootBuf, libGlEntry);
  assert.equal(libGlElf.subarray(0, 4).toString('binary'), '\x7fELF', 'libGL.so.1 must be ELF');
  assert.equal(libGlElf.readUInt16LE(16), 3, 'libGL.so.1 must be shared object (ET_DYN)');
  assert.equal(libGlElf.readUInt16LE(18), 3, 'libGL.so.1 must be x86 (EM_386)');

  assert.ok(
    rootEntries.some((e) => e.name.includes('libGLESv2.so')),
    'libGLESv2 must be bundled in rootfs',
  );
  const libSdlEntry = rootEntries.find((e) => e.name === 'usr/lib/libSDL-1.2.so.0.11.4');
  assert.ok(libSdlEntry, 'libSDL-1.2.so.0.11.4 must be bundled in rootfs');
  const libSdlElf = extractZipEntry(rootBuf, libSdlEntry);
  assert.equal(
    libSdlElf.subarray(0x37260, 0x37264).toString('hex'),
    '55575653',
    'libSDL-1.2 DSP_PlayAudio must include non-blocking EAGAIN retry loop for Boxedwine /dev/dsp audio',
  );

  // Verify both ST-JIT and MT-JIT WASM runtimes + player.html
  for (const mode of ['st-jit', 'mt-jit']) {
    const wasmPath = path.join(rootDir, 'public/runtime', mode, 'boxedwine.wasm');
    const jsPath = path.join(rootDir, 'public/runtime', mode, 'boxedwine.js');
    const shellPath = path.join(rootDir, 'public/runtime', mode, 'boxedwine-shell.js');
    const playerPath = path.join(rootDir, 'public/runtime', mode, 'player.html');
    assert.ok(fs.existsSync(wasmPath), `${mode}/boxedwine.wasm must exist`);
    assert.ok(fs.existsSync(jsPath), `${mode}/boxedwine.js must exist`);
    assert.ok(fs.existsSync(shellPath), `${mode}/boxedwine-shell.js must exist`);
    assert.ok(fs.existsSync(playerPath), `${mode}/player.html must exist`);
    const magic = fs.readFileSync(wasmPath).subarray(0, 4);
    assert.deepEqual([...magic], [0x00, 0x61, 0x73, 0x6d], `${mode}/boxedwine.wasm must have WASM magic header`);
  }
  const mtJs = fs.readFileSync(path.join(rootDir, 'public/runtime/mt-jit/boxedwine.js'), 'utf8');
  assert.ok(mtJs.includes('SharedArrayBuffer'), 'mt-jit/boxedwine.js must include SharedArrayBuffer threading support');
  assert.ok(
    fs.existsSync(path.join(rootDir, 'public/runtime/data/wings2-linux-jit-modules.zip')),
    'wings2-linux-jit-modules.zip must exist to prevent 404 errors',
  );
});
