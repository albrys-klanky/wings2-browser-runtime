export interface PerfSample {
  timestampMs: number;
  mips: number;
  presentFps: number;
  frameTimeMs: number;
  gameFps: number | null;
  memoryMb: number;
}

export interface PerfSummary {
  sampleCount: number;
  latestMips: number;
  avgMips: number;
  peakMips: number;
  avgPresentFps: number;
  latestGameFps: number | null;
  p50FrameTimeMs: number;
  p95FrameTimeMs: number;
  jitterMs: number;
  latestMemoryMb: number;
}

export function percentile(sortedValues: readonly number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  const clamped = Math.max(0, Math.min(1, p));
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil(clamped * sortedValues.length) - 1),
  );
  return sortedValues[idx];
}

export function summarizePerfSamples(samples: readonly PerfSample[]): PerfSummary {
  if (samples.length === 0) {
    return {
      sampleCount: 0,
      latestMips: 0,
      avgMips: 0,
      peakMips: 0,
      avgPresentFps: 0,
      latestGameFps: null,
      p50FrameTimeMs: 0,
      p95FrameTimeMs: 0,
      jitterMs: 0,
      latestMemoryMb: 0,
    };
  }

  let mipsSum = 0;
  let mipsCount = 0;
  let peakMips = 0;
  let fpsSum = 0;
  let fpsCount = 0;
  let latestGameFps: number | null = null;
  const frameTimes: number[] = [];

  for (const s of samples) {
    if (s.mips > 0) {
      mipsSum += s.mips;
      mipsCount++;
      if (s.mips > peakMips) peakMips = s.mips;
    }
    if (s.presentFps > 0) {
      fpsSum += s.presentFps;
      fpsCount++;
    }
    if (s.frameTimeMs > 0) {
      frameTimes.push(s.frameTimeMs);
    }
    if (s.gameFps !== null && Number.isFinite(s.gameFps)) {
      latestGameFps = s.gameFps;
    }
  }

  frameTimes.sort((a, b) => a - b);
  const p50 = percentile(frameTimes, 0.5);
  const p95 = percentile(frameTimes, 0.95);
  const meanFt =
    frameTimes.length > 0
      ? frameTimes.reduce((acc, v) => acc + v, 0) / frameTimes.length
      : 0;
  const variance =
    frameTimes.length > 1
      ? frameTimes.reduce((acc, v) => acc + (v - meanFt) ** 2, 0) / frameTimes.length
      : 0;

  const last = samples[samples.length - 1];
  return {
    sampleCount: samples.length,
    latestMips: last.mips,
    avgMips: mipsCount > 0 ? Math.round(mipsSum / mipsCount) : 0,
    peakMips,
    avgPresentFps: fpsCount > 0 ? Math.round(fpsSum / fpsCount) : 0,
    latestGameFps,
    p50FrameTimeMs: Number(p50.toFixed(1)),
    p95FrameTimeMs: Number(p95.toFixed(1)),
    jitterMs: Number(Math.sqrt(variance).toFixed(1)),
    latestMemoryMb: last.memoryMb,
  };
}

export class PerfRingBuffer {
  private readonly capacity: number;
  private readonly items: PerfSample[] = [];

  constructor(capacity = 120) {
    this.capacity = Math.max(4, capacity);
  }

  push(sample: PerfSample): void {
    this.items.push(sample);
    if (this.items.length > this.capacity) {
      this.items.shift();
    }
  }

  clear(): void {
    this.items.length = 0;
  }

  getSamples(): readonly PerfSample[] {
    return this.items;
  }

  summarize(): PerfSummary {
    return summarizePerfSamples(this.items);
  }
}
