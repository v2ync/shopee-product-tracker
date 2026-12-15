import { describe, expect, it } from 'vitest';
import {
  assess,
  DEFAULT_QUALITY_POLICY,
  type PreviousSeriesState,
  type PriceObservationSample,
} from '../../src/modules/pricing/quality';
import { computeObservedStatistics } from '../../src/modules/pricing/statistics';

describe('price quality assessment and freshness rules', () => {
  it('does not renew freshness on cache hit', () => {
    const t08 = new Date('2026-12-15T08:00:00.000Z');
    const t09 = new Date('2026-12-15T09:00:00.000Z');
    const t10 = new Date('2026-12-15T10:00:00.000Z');

    // 1. 08:00 api 500000 -> first valid point AND fresh API proof.
    const r1 = assess(
      {
        status: 'success',
        source: 'api',
        priceVnd: 500_000n,
        currency: 'VND',
        receivedAt: t08,
        sourceTimeRaw: '2026-12-15 08:00:00',
        sourceAt: null,
        subjectKind: 'LISTING',
      },
      null,
      DEFAULT_QUALITY_POLICY,
    );

    expect(r1).toMatchObject({
      decision: 'ACCEPT',
      quality: 'UNVERIFIED',
      recordPoint: true,
      advanceLatestValid: true,
      renewFreshness: true,
      alertEligible: true,
      freshness: 'UNKNOWN',
    });

    const stateAfter08: PreviousSeriesState = {
      pointId: 'pt-1',
      priceVnd: 500_000n,
      originalPriceVnd: null,
      receivedAt: t08,
      sourceAt: null,
      lastFreshAt: t08,
      lastFreshPriceVnd: 500_000n,
      lastCheckAt: t08,
    };

    // 2. 09:00 db 500000 -> cache hit with same price MUST NOT renew freshness or duplicate history point.
    const r2 = assess(
      {
        status: 'success',
        source: 'db',
        priceVnd: 500_000n,
        currency: 'VND',
        receivedAt: t09,
        sourceTimeRaw: '2026-12-15 08:00:00',
        sourceAt: null,
        subjectKind: 'LISTING',
      },
      stateAfter08,
      DEFAULT_QUALITY_POLICY,
    );

    expect(r2).toMatchObject({
      decision: 'UNCHANGED',
      recordPoint: false,
      advanceLatestValid: false,
      renewFreshness: false,
      alertEligible: true, // still covered by 08:00 API proof for 500000 within 180 min
    });

    // 3. 10:00 db 490000 -> cache changed price -> NOT enough fresh evidence for alert, needs refresh!
    const r3 = assess(
      {
        status: 'success',
        source: 'db',
        priceVnd: 490_000n,
        currency: 'VND',
        receivedAt: t10,
        sourceTimeRaw: '2026-12-15 09:55:00',
        sourceAt: null,
        subjectKind: 'LISTING',
      },
      stateAfter08,
      DEFAULT_QUALITY_POLICY,
    );

    expect(r3).toMatchObject({
      decision: 'ACCEPT',
      recordPoint: true,
      advanceLatestValid: true,
      renewFreshness: false,
      alertEligible: false,
      needsRefresh: true,
      reason: 'CACHE_PRICE_CHANGED_NEEDS_REFRESH',
    });
  });

  it('keeps previous valid point on late, stale, wrong currency, wrong SKU, zero price, and 90% drop', () => {
    const t10 = new Date('2026-12-15T10:00:00.000Z');
    const prev: PreviousSeriesState = {
      pointId: 'pt-valid',
      priceVnd: 900_000n,
      originalPriceVnd: null,
      receivedAt: t10,
      sourceAt: new Date('2026-12-15T09:55:00.000Z'),
      lastFreshAt: t10,
      lastFreshPriceVnd: 900_000n,
      lastCheckAt: t10,
    };

    const baseSample: PriceObservationSample = {
      status: 'success',
      source: 'api',
      priceVnd: 900_000n,
      currency: 'VND',
      receivedAt: new Date('2026-12-15T10:05:00.000Z'),
      sourceTimeRaw: '2026-12-15T10:05:00Z',
      sourceAt: new Date('2026-12-15T10:05:00.000Z'),
      subjectKind: 'LISTING',
    };

    // Late arrival (receivedAt < previous.receivedAt)
    const late = assess(
      { ...baseSample, priceVnd: 850_000n, receivedAt: new Date('2026-12-15T09:50:00.000Z') },
      prev,
      DEFAULT_QUALITY_POLICY,
    );
    expect(late.advanceLatestValid).toBe(false);
    expect(late.decision).toBe('STALE_REFERENCE');

    // Stale response
    const stale = assess(
      { ...baseSample, status: 'stale', source: 'fallback', priceVnd: 800_000n },
      prev,
      DEFAULT_QUALITY_POLICY,
    );
    expect(stale.advanceLatestValid).toBe(false);
    expect(stale.decision).toBe('STALE_REFERENCE');

    // Wrong currency
    const wrongCurrency = assess({ ...baseSample, currency: 'USD' }, prev, DEFAULT_QUALITY_POLICY);
    expect(wrongCurrency.advanceLatestValid).toBe(false);
    expect(wrongCurrency.decision).toBe('REJECT');

    // Wrong SKU on VARIANT subject
    const wrongSku = assess(
      {
        ...baseSample,
        subjectKind: 'VARIANT',
        expectedVariantExternalId: '111',
        sampleVariantExternalId: null,
      },
      prev,
      DEFAULT_QUALITY_POLICY,
    );
    expect(wrongSku.advanceLatestValid).toBe(false);
    expect(wrongSku.decision).toBe('REJECT');
    expect(wrongSku.reason).toBe('VARIANT_PRICE_UNAVAILABLE');

    // Zero price
    const zeroPrice = assess({ ...baseSample, priceVnd: 0n }, prev, DEFAULT_QUALITY_POLICY);
    expect(zeroPrice.advanceLatestValid).toBe(false);
    expect(zeroPrice.decision).toBe('REJECT');

    // 90% drop (900k -> 90k) -> isolated as SUSPECT, keeps previous valid point!
    const drop90 = assess({ ...baseSample, priceVnd: 90_000n }, prev, DEFAULT_QUALITY_POLICY);
    expect(drop90).toMatchObject({
      decision: 'SUSPECT',
      quality: 'SUSPECT',
      recordPoint: true,
      advanceLatestValid: false,
      renewFreshness: false,
      alertEligible: false,
      earlyAlertCandidate: true,
      needsRefresh: true,
    });
  });

  it('computes duration-weighted observed average with fake gap matching tracking.md fixture', () => {
    // Fixture from docs/modules/tracking.md:
    // 08-10h: 500k (2h), 10-11h: 400k (1h), gap 11-13h (2h), 13-14h: 600k (1h), checked until 14h.
    // Expected: coverage 4/6 hours, avg 500k, min 400k, max 600k.
    const h = (hour: number) => new Date(`2026-12-15T${String(hour).padStart(2, '0')}:00:00.000Z`);

    const result = computeObservedStatistics({
      points: [
        { receivedAt: h(8), priceVnd: 500_000n },
        { receivedAt: h(10), priceVnd: 400_000n },
        { receivedAt: h(13), priceVnd: 600_000n },
      ],
      gaps: [{ startsAt: h(11), endsAt: h(13) }],
      windowStart: h(8),
      windowEnd: h(14),
      lastValidCheckAt: h(14),
    });

    expect(result.coverage.coveredMs).toBe(4 * 3600 * 1000);
    expect(result.coverage.expectedMs).toBe(6 * 3600 * 1000);
    expect(result.stats).toMatchObject({
      minVnd: '400000',
      maxVnd: '600000',
      avgVnd: '500000',
      pointCount: 3,
    });
  });
});
