import { Inject, Injectable } from '@nestjs/common';
import {
  PriceKind,
  PriceProvenance,
  PriceQuality,
  Prisma,
  ProductAvailability,
} from '@prisma/client';
import { CLOCK, type Clock } from '../../common/clock';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { PriceSource, ProviderItemStatus, Quote } from '../../providers/price-provider';
import { CatalogService } from '../products/catalog.service';
import {
  assess,
  DEFAULT_QUALITY_POLICY,
  parseZonedTimestamp,
  type PreviousSeriesState,
  type QualityAssessment,
  type QualityPolicy,
} from './quality';

const SUCCESS_CHECK_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const FAILURE_CHECK_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days
const RAW_PAYLOAD_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface RecordObservationInput {
  unitId: string;
  claimVersion: number;
  attemptNo: number;
  productId: string;
  sourceCode: string;
  httpStatus: number | null;
  itemStatus: ProviderItemStatus;
  reason: string | null;
  receivedAt: Date;
  quote: Quote | null;
  afterGap?: boolean;
  policy?: QualityPolicy;
}

export interface RecordObservationOutcome {
  ignored: boolean;
  duplicate: boolean;
  seriesId: string | null;
  pointId: string | null;
  assessment: QualityAssessment | null;
  reason: string | null;
}

function toProvenance(source: PriceSource | undefined): PriceProvenance {
  switch (source) {
    case 'api':
      return PriceProvenance.API;
    case 'db':
      return PriceProvenance.DB;
    case 'fallback':
      return PriceProvenance.FALLBACK;
    default:
      return PriceProvenance.UNKNOWN;
  }
}

@Injectable()
export class ObservationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogService: CatalogService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async saveRawPayload(
    requestKey: string,
    capturedAt: Date,
    sanitizedBody: Record<string, unknown>,
  ): Promise<void> {
    const expiresAt = new Date(capturedAt.getTime() + RAW_PAYLOAD_TTL_MS);
    await this.prisma.rawPayload.upsert({
      where: { requestKey },
      update: {},
      create: {
        requestKey,
        capturedAt,
        expiresAt,
        sanitizedBody: sanitizedBody as Prisma.InputJsonValue,
      },
    });
  }

  async recordResult(
    tx: Prisma.TransactionClient,
    input: RecordObservationInput,
  ): Promise<RecordObservationOutcome> {
    // 1. Verify fetch_unit claim version to prevent stale/late claim overwrite.
    const unit = await tx.fetchUnit.findUnique({ where: { id: input.unitId } });
    if (!unit || unit.claimVersion !== input.claimVersion) {
      return {
        ignored: true,
        duplicate: false,
        seriesId: null,
        pointId: null,
        assessment: null,
        reason: 'stale_claim_version',
      };
    }

    // 2. Idempotency check on (unitId, attemptNo) in price_checks.
    const existingCheck = await tx.priceCheck.findUnique({
      where: { unitId_attemptNo: { unitId: input.unitId, attemptNo: input.attemptNo } },
    });
    if (existingCheck) {
      return {
        ignored: false,
        duplicate: true,
        seriesId: existingCheck.seriesId,
        pointId: null,
        assessment: null,
        reason: 'already_recorded',
      };
    }

    // 3. Ensure listing subject and BASE/VND series exist, then lock series row FOR UPDATE!
    const listingSubject = await tx.subject.findUnique({
      where: { productId_scopeKey: { productId: input.productId, scopeKey: 'listing' } },
    });
    if (!listingSubject) {
      return {
        ignored: true,
        duplicate: false,
        seriesId: null,
        pointId: null,
        assessment: null,
        reason: 'missing_listing_subject',
      };
    }

    const series = await this.catalogService.ensureSeries(
      listingSubject.id,
      input.sourceCode,
      PriceKind.BASE,
      'VND',
      tx,
    );

    // Lock the series row so concurrent writers strictly serialize seq & latest_valid_point_id.
    await tx.$queryRaw`SELECT id FROM price_series WHERE id = ${series.id}::uuid FOR UPDATE`;

    const lockedSeries = await tx.priceSeries.findUniqueOrThrow({
      where: { id: series.id },
      include: { latestValidPoint: true },
    });

    const previous: PreviousSeriesState | null = lockedSeries.latestValidPoint
      ? {
          pointId: lockedSeries.latestValidPoint.id,
          priceVnd: lockedSeries.latestValidPoint.priceVnd,
          originalPriceVnd: lockedSeries.latestValidPoint.originalVnd,
          receivedAt: lockedSeries.latestValidPoint.receivedAt,
          sourceAt: lockedSeries.latestValidPoint.sourceAt,
          lastFreshAt: lockedSeries.lastFreshAt,
          lastFreshPriceVnd: lockedSeries.lastFreshPriceVnd,
          lastCheckAt: lockedSeries.lastCheckAt,
        }
      : null;

    const quote = input.quote;
    const priceVnd = quote?.priceVnd ? BigInt(quote.priceVnd) : null;
    const originalPriceVnd = quote?.originalPriceVnd ? BigInt(quote.originalPriceVnd) : null;
    const sourceAt = parseZonedTimestamp(quote?.lastUpdateRaw ?? null);
    const provenance = quote ? toProvenance(quote.source) : null;

    const assessment = assess(
      {
        status: input.itemStatus,
        source: quote?.source ?? 'unknown',
        priceVnd,
        originalPriceVnd,
        currency: 'VND',
        currencyInferred: quote?.currencyInferred,
        receivedAt: input.receivedAt,
        sourceTimeRaw: quote?.lastUpdateRaw ?? null,
        sourceAt,
        subjectKind: listingSubject.kind,
        sampleVariantExternalId: quote?.variantExternalId ?? null,
        hasOpenGap: input.afterGap ?? false,
      },
      previous,
      input.policy ?? DEFAULT_QUALITY_POLICY,
    );

    // 4. Always write price_check row (even when price is unchanged or failed).
    const isSuccessCheck = assessment.decision === 'ACCEPT' || assessment.decision === 'UNCHANGED';
    const expiresAt = new Date(
      input.receivedAt.getTime() + (isSuccessCheck ? SUCCESS_CHECK_TTL_MS : FAILURE_CHECK_TTL_MS),
    );

    await tx.priceCheck.create({
      data: {
        seriesId: lockedSeries.id,
        unitId: input.unitId,
        attemptNo: input.attemptNo,
        receivedAt: input.receivedAt,
        httpStatus: input.httpStatus,
        itemStatus: input.itemStatus,
        provenance,
        sourceTimeRaw: quote?.lastUpdateRaw ?? null,
        priceVnd,
        reason: input.reason ?? assessment.reason,
        expiresAt,
      },
    });

    // 5. Write price_history point only when assessment says recordPoint=true.
    let createdPointId: string | null = null;
    if (assessment.recordPoint && priceVnd !== null) {
      const sampleKey = `${lockedSeries.id}:${input.unitId}:${input.attemptNo}`;
      const existingPoint = await tx.priceHistory.findUnique({ where: { sampleKey } });
      if (existingPoint) {
        createdPointId = existingPoint.id;
      } else {
        const lastSeqRow = await tx.priceHistory.findFirst({
          where: { seriesId: lockedSeries.id },
          orderBy: { seq: 'desc' },
          select: { seq: true },
        });
        const nextSeq = (lastSeqRow?.seq ?? 0n) + 1n;

        const created = await tx.priceHistory.create({
          data: {
            seriesId: lockedSeries.id,
            seq: nextSeq,
            priceVnd,
            originalVnd: originalPriceVnd,
            receivedAt: input.receivedAt,
            sourceTimeRaw: quote?.lastUpdateRaw ?? null,
            sourceAt,
            provenance: provenance ?? PriceProvenance.UNKNOWN,
            quality: assessment.quality as PriceQuality,
            reason: assessment.reason,
            afterGap: input.afterGap ?? false,
            sampleKey,
          },
        });
        createdPointId = created.id;
      }
    }

    // 6. Update price_series pointers strictly according to assessment.
    const seriesUpdate: Prisma.PriceSeriesUpdateInput = {
      lastCheckAt: input.receivedAt,
      lastStatus: assessment.decision,
    };

    if (isSuccessCheck) {
      seriesUpdate.lastSuccessAt = input.receivedAt;
    }
    if (assessment.advanceLatestValid && createdPointId) {
      seriesUpdate.latestValidPoint = { connect: { id: createdPointId } };
    }
    if (assessment.renewFreshness && priceVnd !== null) {
      seriesUpdate.lastFreshAt = input.receivedAt;
      seriesUpdate.lastFreshPriceVnd = priceVnd;
    }

    await tx.priceSeries.update({
      where: { id: lockedSeries.id },
      data: seriesUpdate,
    });

    // 7. Update verified product metadata without overwriting non-null values or falsely marking REMOVED.
    if (quote && isSuccessCheck) {
      const meta = quote.metadata ?? {};
      const availability =
        meta.inStock === true
          ? ProductAvailability.AVAILABLE
          : meta.inStock === false
            ? ProductAvailability.OUT_OF_STOCK
            : undefined;

      await this.catalogService.applyProductMetadata(
        input.productId,
        {
          shopId: typeof meta.shopId === 'string' ? meta.shopId : undefined,
          shopName: typeof meta.shopName === 'string' ? meta.shopName : undefined,
          productName: typeof meta.productName === 'string' ? meta.productName : undefined,
          canonicalUrl: typeof meta.productLink === 'string' ? meta.productLink : undefined,
          imageUrl: typeof meta.imageUrl === 'string' ? meta.imageUrl : undefined,
          category: typeof meta.category === 'string' ? meta.category : undefined,
          rating: typeof meta.rating === 'number' ? meta.rating : undefined,
          soldCount: typeof meta.sales === 'number' ? meta.sales : undefined,
          availability,
          lastSeenAt: input.receivedAt,
        },
        tx,
      );
    }

    return {
      ignored: false,
      duplicate: false,
      seriesId: lockedSeries.id,
      pointId: createdPointId,
      assessment,
      reason: assessment.reason,
    };
  }
}
