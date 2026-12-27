# Wings 2 — Native Browser Runtime

Browser runtime for **Wings 2 v1.3.6** (Miika Virpioja) running the unmodified 32-bit x86 Linux ELF binary 100% client-side via Boxedwine WASM JIT, OpenGL 1.1 → WebGL2, and AudioWorklet sound output.

## Key Capabilities
- **100% Static Client-Side Execution**: Runs directly in the browser using Boxedwine MT-JIT (`SharedArrayBuffer`) with automatic ST-JIT fallback.
- **Hardware WebGL2 Rendering**: Translates Wings 2's OpenGL 1.1 calls via the bundled TinyCore rootfs WebGL2 `libGL` shim.
- **AudioWorklet Sound & Music**: Patched `libSDL-1.2` `DSP_PlayAudio` retry loop and automatic host audio unlock for 22.05 kHz music and SFX streaming.
- **Launcher & HUD**: JIT mode, audio sample rate, and Memory / IndexedDB storage configuration, plus in-game FPS, mute/unmute, controls sheet, and live diagnostics.

## Development
```bash
npm install
npm run dev
```

## Verification
```bash
npx tsx --test tests/runtime.test.ts
npm run lint
npm run build
```
