import type { PriceQuality, SubjectKind } from '@prisma/client';
import type { PriceSource, ProviderItemStatus } from '../../providers/price-provider';

export interface QualityPolicy {
  freshMaxAgeMinutes: number;
  flagDeltaPct: number;
  refreshDeltaPct: number;
  isolateDeltaPct: number;
}

export const DEFAULT_QUALITY_POLICY: QualityPolicy = {
  freshMaxAgeMinutes: 180,
  flagDeltaPct: 30,
  refreshDeltaPct: 50,
  isolateDeltaPct: 80,
};

export interface PriceObservationSample {
  status: ProviderItemStatus;
  source: PriceSource;
  priceVnd: bigint | null;
  originalPriceVnd?: bigint | null;
  currency: string;
  currencyInferred?: boolean;
  receivedAt: Date;
  sourceTimeRaw: string | null;
  sourceAt: Date | null;
  subjectKind: SubjectKind;
  expectedVariantExternalId?: string | null;
  sampleVariantExternalId?: string | null;
  sourceFlaggedSuspect?: boolean;
  hasOpenGap?: boolean;
}

export interface PreviousSeriesState {
  pointId: string;
  priceVnd: bigint;
  originalPriceVnd: bigint | null;
  receivedAt: Date;
  sourceAt: Date | null;
  lastFreshAt: Date | null;
  lastFreshPriceVnd: bigint | null;
  lastCheckAt: Date | null;
}

export type AssessmentDecision = 'ACCEPT' | 'UNCHANGED' | 'SUSPECT' | 'STALE_REFERENCE' | 'REJECT';

export type FreshnessLabel = 'FRESH' | 'STALE' | 'UNKNOWN';

export interface QualityAssessment {
  decision: AssessmentDecision;
  quality: PriceQuality;
  recordPoint: boolean;
  advanceLatestValid: boolean;
  renewFreshness: boolean;
  alertEligible: boolean;
  earlyAlertCandidate: boolean;
  needsRefresh: boolean;
  flagged: boolean;
  freshness: FreshnessLabel;
  reason: string | null;
}

export function parseZonedTimestamp(raw: string | null): Date | null {
  if (!raw) return null;
  const match = /^(\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(
    raw.trim(),
  );
  if (!match) return null;
  const ms = Date.parse(raw.trim());
  return Number.isFinite(ms) ? new Date(ms) : null;
}

export function isFreshProofValid(
  priceVnd: bigint,
  lastFreshAt: Date | null,
  lastFreshPriceVnd: bigint | null,
  now: Date,
  freshMaxAgeMinutes: number = DEFAULT_QUALITY_POLICY.freshMaxAgeMinutes,
): boolean {
  if (!lastFreshAt || lastFreshPriceVnd === null) return false;
  if (lastFreshPriceVnd !== priceVnd) return false;
  const ageMs = now.getTime() - lastFreshAt.getTime();
  return ageMs >= 0 && ageMs <= freshMaxAgeMinutes * 60_000;
}

export function assess(
  sample: PriceObservationSample,
  previous: PreviousSeriesState | null,
  policy: QualityPolicy = DEFAULT_QUALITY_POLICY,
): QualityAssessment {
  // 1. Stale / fallback status -> reference only, never advance latest valid point.
  if (sample.status === 'stale' || sample.source === 'fallback') {
    return {
      decision: 'STALE_REFERENCE',
      quality: 'REJECTED',
      recordPoint: false,
      advanceLatestValid: false,
      renewFreshness: false,
      alertEligible: false,
      earlyAlertCandidate: false,
      needsRefresh: true,
      flagged: false,
      freshness: 'STALE',
      reason: 'STALE_OR_FALLBACK',
    };
  }

  // 2. Hard invalid cases (status != success, non-positive price, wrong currency, wrong SKU).
  if (sample.status !== 'success') {
    return {
      decision: 'REJECT',
      quality: 'REJECTED',
      recordPoint: false,
      advanceLatestValid: false,
      renewFreshness: false,
      alertEligible: false,
      earlyAlertCandidate: false,
      needsRefresh: false,
      flagged: false,
      freshness: 'UNKNOWN',
      reason: `PROVIDER_STATUS_${sample.status.toUpperCase()}`,
    };
  }

  if (sample.currency.toUpperCase() !== 'VND') {
    return {
      decision: 'REJECT',
      quality: 'REJECTED',
      recordPoint: false,
      advanceLatestValid: false,
      renewFreshness: false,
      alertEligible: false,
      earlyAlertCandidate: false,
      needsRefresh: false,
      flagged: false,
      freshness: 'UNKNOWN',
      reason: 'UNSUPPORTED_CURRENCY',
    };
  }

  if (sample.priceVnd === null || sample.priceVnd <= 0n) {
    return {
      decision: 'REJECT',
      quality: 'REJECTED',
      recordPoint: false,
      advanceLatestValid: false,
      renewFreshness: false,
      alertEligible: false,
      earlyAlertCandidate: false,
      needsRefresh: false,
      flagged: false,
      freshness: 'UNKNOWN',
      reason: 'INVALID_PRICE',
    };
  }

  if (sample.subjectKind === 'VARIANT') {
    if (
      !sample.expectedVariantExternalId ||
      sample.sampleVariantExternalId !== sample.expectedVariantExternalId
    ) {
      return {
        decision: 'REJECT',
        quality: 'REJECTED',
        recordPoint: false,
        advanceLatestValid: false,
        renewFreshness: false,
        alertEligible: false,
        earlyAlertCandidate: false,
        needsRefresh: false,
        flagged: false,
        freshness: 'UNKNOWN',
        reason: 'VARIANT_PRICE_UNAVAILABLE',
      };
    }
  }

  // 3. Ordering & trusted-timestamp freshness checks.
  const maxAgeMs = policy.freshMaxAgeMinutes * 60_000;
  let freshness: FreshnessLabel = 'UNKNOWN';

  if (sample.sourceAt) {
    const sourceAgeMs = sample.receivedAt.getTime() - sample.sourceAt.getTime();
    if (sourceAgeMs > maxAgeMs) {
      return {
        decision: 'STALE_REFERENCE',
        quality: 'REJECTED',
        recordPoint: false,
        advanceLatestValid: false,
        renewFreshness: false,
        alertEligible: false,
        earlyAlertCandidate: false,
        needsRefresh: true,
        flagged: false,
        freshness: 'STALE',
        reason: 'SOURCE_TIMESTAMP_TOO_OLD',
      };
    }
    freshness = 'FRESH';
  }

  if (previous) {
    if (sample.receivedAt.getTime() < previous.receivedAt.getTime()) {
      return {
        decision: 'STALE_REFERENCE',
        quality: 'REJECTED',
        recordPoint: false,
        advanceLatestValid: false,
        renewFreshness: false,
        alertEligible: false,
        earlyAlertCandidate: false,
        needsRefresh: false,
        flagged: false,
        freshness,
        reason: 'OUT_OF_ORDER_LATE_SAMPLE',
      };
    }
    if (
      sample.sourceAt &&
      previous.sourceAt &&
      sample.sourceAt.getTime() < previous.sourceAt.getTime()
    ) {
      return {
        decision: 'STALE_REFERENCE',
        quality: 'REJECTED',
        recordPoint: false,
        advanceLatestValid: false,
        renewFreshness: false,
        alertEligible: false,
        earlyAlertCandidate: false,
        needsRefresh: false,
        flagged: false,
        freshness: 'STALE',
        reason: 'OLDER_THAN_KNOWN_SOURCE_TIMESTAMP',
      };
    }
  }

  // 4. Anomaly check via integer multiplication against previous valid point.
  let flagged = false;
  if (sample.sourceFlaggedSuspect) {
    return {
      decision: 'SUSPECT',
      quality: 'SUSPECT',
      recordPoint: true,
      advanceLatestValid: false,
      renewFreshness: false,
      alertEligible: false,
      earlyAlertCandidate: previous !== null && sample.priceVnd < previous.priceVnd,
      needsRefresh: true,
      flagged: true,
      freshness,
      reason: 'SOURCE_FLAGGED_SUSPECT',
    };
  }

  if (previous && previous.priceVnd > 0n) {
    const diff =
      sample.priceVnd >= previous.priceVnd
        ? sample.priceVnd - previous.priceVnd
        : previous.priceVnd - sample.priceVnd;
    const isDrop = sample.priceVnd < previous.priceVnd;

    if (diff * 100n >= previous.priceVnd * BigInt(policy.isolateDeltaPct)) {
      return {
        decision: 'SUSPECT',
        quality: 'SUSPECT',
        recordPoint: true,
        advanceLatestValid: false,
        renewFreshness: false,
        alertEligible: false,
        earlyAlertCandidate: isDrop,
        needsRefresh: true,
        flagged: true,
        freshness,
        reason: 'ANOMALY_ISOLATED',
      };
    }

    if (diff * 100n >= previous.priceVnd * BigInt(policy.refreshDeltaPct)) {
      return {
        decision: 'SUSPECT',
        quality: 'SUSPECT',
        recordPoint: true,
        advanceLatestValid: false,
        renewFreshness: false,
        alertEligible: false,
        earlyAlertCandidate: isDrop,
        needsRefresh: true,
        flagged: true,
        freshness,
        reason: 'ANOMALY_REQUIRES_REFRESH',
      };
    }

    if (diff * 100n >= previous.priceVnd * BigInt(policy.flagDeltaPct)) {
      flagged = true;
    }
  }

  // 5. Provenance & Freshness proof evaluation.
  const isApi = sample.source === 'api';
  const renewFreshness = isApi;

  const sampleOriginal = sample.originalPriceVnd ?? null;
  const priceChanged =
    !previous ||
    previous.priceVnd !== sample.priceVnd ||
    previous.originalPriceVnd !== sampleOriginal ||
    sample.hasOpenGap === true;

  if (!priceChanged) {
    const hasValidProof =
      isApi ||
      isFreshProofValid(
        sample.priceVnd,
        previous.lastFreshAt,
        previous.lastFreshPriceVnd,
        sample.receivedAt,
        policy.freshMaxAgeMinutes,
      );

    return {
      decision: 'UNCHANGED',
      quality: 'UNVERIFIED',
      recordPoint: false,
      advanceLatestValid: false,
      renewFreshness,
      alertEligible: hasValidProof,
      earlyAlertCandidate: false,
      needsRefresh: !hasValidProof,
      flagged: false,
      freshness,
      reason: isApi ? null : 'CACHE_HIT_NO_CHANGE',
    };
  }

  // Price changed (or first valid point / post-gap restart).
  const alertEligible = isApi;
  const needsRefresh = !isApi;
  const reason = !isApi
    ? 'CACHE_PRICE_CHANGED_NEEDS_REFRESH'
    : flagged
      ? 'SIGNIFICANT_CHANGE'
      : null;

  return {
    decision: 'ACCEPT',
    quality: 'UNVERIFIED',
    recordPoint: true,
    advanceLatestValid: true,
    renewFreshness,
    alertEligible,
    earlyAlertCandidate: false,
    needsRefresh,
    flagged,
    freshness,
    reason,
  };
}
