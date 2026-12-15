export interface DailyPriceSample {
  date: string;
  priceVnd: bigint;
}

export interface DailyCoverage {
  coveredDays: number;
  expectedDays: number;
  ratio: number;
}

export interface DailyStats {
  minVnd: string;
  maxVnd: string;
  avgVnd: string;
  medianVnd: string;
  pointCount: number;
}

export interface ObservedPointSample {
  receivedAt: Date;
  priceVnd: bigint;
}

export interface TrackingGapInterval {
  startsAt: Date;
  endsAt: Date | null;
}

export interface ObservedCoverage {
  coveredMs: number;
  expectedMs: number;
  ratio: number;
}

export interface ObservedStats {
  minVnd: string | null;
  maxVnd: string | null;
  avgVnd: string | null;
  pointCount: number;
}

const MS_PER_DAY = 86_400_000;

function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (2n * denominator);
}

export function inclusiveCalendarDays(fromDate: string, toDate: string): number {
  const fromMs = Date.parse(`${fromDate}T00:00:00.000Z`);
  const toMs = Date.parse(`${toDate}T00:00:00.000Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs < fromMs) {
    return 0;
  }
  return Math.floor((toMs - fromMs) / MS_PER_DAY) + 1;
}

export function computeDailyStatistics(
  samples: readonly DailyPriceSample[],
  fromDate: string,
  toDate: string,
): { coverage: DailyCoverage; stats: DailyStats | null } {
  const expectedDays = inclusiveCalendarDays(fromDate, toDate);

  // Deduplicate by calendar date and keep strictly within [fromDate, toDate].
  const byDate = new Map<string, bigint>();
  for (const sample of samples) {
    if (sample.date < fromDate || sample.date > toDate) continue;
    byDate.set(sample.date, sample.priceVnd);
  }

  const values = [...byDate.values()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const coveredDays = values.length;
  const ratio = expectedDays > 0 ? Number((coveredDays / expectedDays).toFixed(4)) : 0;

  if (coveredDays === 0) {
    return {
      coverage: { coveredDays: 0, expectedDays, ratio: 0 },
      stats: null,
    };
  }

  const min = values[0]!;
  const max = values[coveredDays - 1]!;
  let sum = 0n;
  for (const v of values) {
    sum += v;
  }
  const avg = divRoundHalfUp(sum, BigInt(coveredDays));

  const mid = Math.floor(coveredDays / 2);
  const median =
    coveredDays % 2 === 1 ? values[mid]! : divRoundHalfUp(values[mid - 1]! + values[mid]!, 2n);

  return {
    coverage: { coveredDays, expectedDays, ratio },
    stats: {
      minVnd: min.toString(),
      maxVnd: max.toString(),
      avgVnd: avg.toString(),
      medianVnd: median.toString(),
      pointCount: coveredDays,
    },
  };
}

interface TimeSegment {
  startMs: number;
  endMs: number;
}

function subtractIntervals(
  startMs: number,
  endMs: number,
  excluded: readonly TimeSegment[],
): TimeSegment[] {
  if (endMs <= startMs) return [];
  let segments: TimeSegment[] = [{ startMs, endMs }];

  for (const gap of excluded) {
    const next: TimeSegment[] = [];
    for (const seg of segments) {
      if (gap.endMs <= seg.startMs || gap.startMs >= seg.endMs) {
        next.push(seg);
        continue;
      }
      if (gap.startMs > seg.startMs) {
        next.push({ startMs: seg.startMs, endMs: gap.startMs });
      }
      if (gap.endMs < seg.endMs) {
        next.push({ startMs: gap.endMs, endMs: seg.endMs });
      }
    }
    segments = next;
  }

  return segments;
}

export function computeObservedStatistics(params: {
  points: readonly ObservedPointSample[];
  carryInPoint?: ObservedPointSample | null;
  gaps: readonly TrackingGapInterval[];
  windowStart: Date;
  windowEnd: Date;
  lastValidCheckAt: Date | null;
}): { coverage: ObservedCoverage; stats: ObservedStats | null } {
  const windowStartMs = params.windowStart.getTime();
  const windowEndMs = params.windowEnd.getTime();
  const expectedMs = Math.max(0, windowEndMs - windowStartMs);

  if (expectedMs === 0) {
    return {
      coverage: { coveredMs: 0, expectedMs: 0, ratio: 0 },
      stats: null,
    };
  }

  const effectiveEndMs = params.lastValidCheckAt
    ? Math.min(windowEndMs, params.lastValidCheckAt.getTime())
    : windowEndMs;

  if (effectiveEndMs <= windowStartMs) {
    return {
      coverage: { coveredMs: 0, expectedMs, ratio: 0 },
      stats: null,
    };
  }

  const normalizedGaps: TimeSegment[] = params.gaps
    .map((g) => ({
      startMs: g.startsAt.getTime(),
      endMs: g.endsAt ? g.endsAt.getTime() : windowEndMs,
    }))
    .filter((g) => g.endMs > g.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const inWindowPoints = params.points
    .filter((p) => {
      const t = p.receivedAt.getTime();
      return t >= windowStartMs && t <= effectiveEndMs;
    })
    .sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());

  const timeline: Array<{ startMs: number; priceVnd: bigint }> = [];

  if (params.carryInPoint) {
    const carryTime = params.carryInPoint.receivedAt.getTime();
    const gapBetweenCarryAndStart = normalizedGaps.some(
      (g) => g.startMs <= windowStartMs && g.endMs > carryTime,
    );
    if (!gapBetweenCarryAndStart) {
      timeline.push({ startMs: windowStartMs, priceVnd: params.carryInPoint.priceVnd });
    }
  }

  for (const pt of inWindowPoints) {
    const t = pt.receivedAt.getTime();
    const last = timeline[timeline.length - 1];
    if (last && last.startMs === t) {
      last.priceVnd = pt.priceVnd;
    } else {
      timeline.push({ startMs: t, priceVnd: pt.priceVnd });
    }
  }

  if (timeline.length === 0) {
    return {
      coverage: { coveredMs: 0, expectedMs, ratio: 0 },
      stats: null,
    };
  }

  let totalWeighted = 0n;
  let totalCoveredMs = 0;
  let minVnd: bigint | null = null;
  let maxVnd: bigint | null = null;

  for (let i = 0; i < timeline.length; i += 1) {
    const current = timeline[i]!;
    const segEnd = i + 1 < timeline.length ? timeline[i + 1]!.startMs : effectiveEndMs;
    const activeSegments = subtractIntervals(current.startMs, segEnd, normalizedGaps);

    let segmentMs = 0;
    for (const seg of activeSegments) {
      segmentMs += seg.endMs - seg.startMs;
    }

    if (segmentMs > 0) {
      totalCoveredMs += segmentMs;
      totalWeighted += current.priceVnd * BigInt(segmentMs);
      if (minVnd === null || current.priceVnd < minVnd) minVnd = current.priceVnd;
      if (maxVnd === null || current.priceVnd > maxVnd) maxVnd = current.priceVnd;
    }
  }

  const ratio = Number((totalCoveredMs / expectedMs).toFixed(4));

  return {
    coverage: { coveredMs: totalCoveredMs, expectedMs, ratio },
    stats: {
      minVnd: minVnd ? minVnd.toString() : null,
      maxVnd: maxVnd ? maxVnd.toString() : null,
      avgVnd:
        totalCoveredMs > 0
          ? divRoundHalfUp(totalWeighted, BigInt(totalCoveredMs)).toString()
          : null,
      pointCount: timeline.length,
    },
  };
}
