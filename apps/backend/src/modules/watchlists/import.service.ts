import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  FetchMode,
  ImportPreviewState,
  ImportRowStatus,
  JobItemStatus,
  JobKind,
  JobState,
  Platform,
  Prisma,
  TrackingPriority,
  WatchLifecycle,
  WatchMatchState,
} from '@prisma/client';
import { CLOCK, type Clock } from '../../common/clock';
import { hashIdempotencyKey, hashPayload } from '../../common/idempotency';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  extractInputsFromText,
  normalizeItemId,
  parseInput,
} from '../../providers/addlivetag/input';
import { parsePositiveVnd } from '../../providers/addlivetag/mapper';
import { PRICE_PROVIDER, type PriceProvider, ProviderError } from '../../providers/price-provider';
import { DailyHistoryService } from '../pricing/daily-history.service';
import { CatalogService } from '../products/catalog.service';
import { BatchRunner } from '../tracking/batch-runner';
import type { Actor } from '../users/actor.interface';
import { CollectionsService } from './collections.service';
import { TagsService } from './tags.service';
import { computeSelectionKey } from './watch-items.service';

const MAX_IMPORT_ROWS = 500;
const MAX_IMPORT_BYTES = 1024 * 1024; // 1 MiB
const PREVIEW_TTL_MS = 30 * 60 * 1000; // 30 minutes

export interface RawImportRowInput {
  input: unknown;
  variant?: unknown;
  targetPriceVnd?: unknown;
  targetVnd?: unknown;
}

export interface PreviewImportInput {
  text?: string;
  csv?: string;
  jsonText?: string;
  rows?: RawImportRowInput[];
}

export interface ConfirmImportInput {
  rowNumbers: number[];
  defaults?: {
    collectionIds?: string[];
    tagIds?: string[];
    priority?: TrackingPriority;
    notifyEnabled?: boolean;
    saleOptIn?: boolean;
  };
  overrides?: Record<string, { targetVnd?: string; variant?: string }>;
}

interface ParsedRowDraft {
  rowNumber: number;
  rawInput: unknown;
  variant: string | null;
  targetVnd: string | null;
  parseError: string | null;
}

function parseCsvLines(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (inQuotes) {
    throw new BadRequestException({
      code: 'INVALID_INPUT',
      message: 'Malformed CSV: unterminated quoted string.',
    });
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function parseCsvToDrafts(csvText: string): ParsedRowDraft[] {
  if (Buffer.byteLength(csvText, 'utf8') > MAX_IMPORT_BYTES) {
    throw new BadRequestException({
      code: 'INVALID_INPUT',
      message: 'CSV payload exceeds 1 MiB limit.',
    });
  }

  const matrix = parseCsvLines(csvText);
  if (matrix.length < 2) {
    throw new BadRequestException({
      code: 'INVALID_INPUT',
      message: 'CSV must include header row and at least one data row.',
    });
  }

  const headers = matrix[0]!.map((h) => h.trim().toLowerCase());
  const inputIdx = headers.indexOf('input');
  const variantIdx = headers.indexOf('variant');
  const targetIdx =
    headers.indexOf('targetpricevnd') >= 0
      ? headers.indexOf('targetpricevnd')
      : headers.indexOf('targetvnd');

  if (inputIdx < 0) {
    throw new BadRequestException({
      code: 'INVALID_INPUT',
      message: 'CSV header must contain an "input" column.',
    });
  }

  const drafts: ParsedRowDraft[] = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const cols = matrix[i]!;
    const rawInput = (cols[inputIdx] ?? '').trim();
    const rawVariant = variantIdx >= 0 ? (cols[variantIdx] ?? '').trim() : '';
    const rawTarget = targetIdx >= 0 ? (cols[targetIdx] ?? '').trim() : '';
    let targetVnd: string | null = null;
    let parseError: string | null = null;

    if (rawTarget) {
      const valid = parsePositiveVnd(rawTarget);
      if (!valid) {
        parseError = 'invalid_target_vnd';
      } else {
        targetVnd = valid;
      }
    }

    drafts.push({
      rowNumber: i,
      rawInput,
      variant: rawVariant || null,
      targetVnd,
      parseError,
    });
  }

  return drafts;
}

function parseJsonTextToDrafts(jsonText: string): ParsedRowDraft[] {
  if (Buffer.byteLength(jsonText, 'utf8') > MAX_IMPORT_BYTES) {
    throw new BadRequestException({
      code: 'INVALID_INPUT',
      message: 'JSON payload exceeds 1 MiB limit.',
    });
  }

  const cleaned = jsonText.replace(/^\uFEFF/, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new BadRequestException({
      code: 'INVALID_INPUT',
      message: 'Malformed JSON payload.',
    });
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new BadRequestException({
      code: 'INVALID_INPUT',
      message: 'JSON import must be a non-empty array of row objects.',
    });
  }

  return parseRowObjectsToDrafts(parsed);
}

function parseRowObjectsToDrafts(rows: unknown[]): ParsedRowDraft[] {
  const drafts: ParsedRowDraft[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: `Row ${i + 1} must be a JSON object.`,
      });
    }
    const obj = row as Record<string, unknown>;
    const rawVariant =
      typeof obj.variant === 'string' && obj.variant.trim() ? obj.variant.trim() : null;
    const rawTarget = obj.targetPriceVnd ?? obj.targetVnd;
    let targetVnd: string | null = null;
    let parseError: string | null = null;
    if (rawTarget !== undefined && rawTarget !== null && rawTarget !== '') {
      const valid = parsePositiveVnd(rawTarget);
      if (!valid) {
        parseError = 'invalid_target_vnd';
      } else {
        targetVnd = valid;
      }
    }

    drafts.push({
      rowNumber: i + 1,
      rawInput: obj.input,
      variant: rawVariant,
      targetVnd,
      parseError,
    });
  }
  return drafts;
}

@Injectable()
export class ImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogService: CatalogService,
    private readonly collectionsService: CollectionsService,
    private readonly tagsService: TagsService,
    private readonly dailyHistoryService: DailyHistoryService,
    @Inject(PRICE_PROVIDER) private readonly provider: PriceProvider,
    @Inject(CLOCK) private readonly clock: Clock,
    @Optional() @Inject(forwardRef(() => BatchRunner)) private readonly batchRunner?: BatchRunner,
  ) {}

  async preview(actor: Actor, input: PreviewImportInput) {
    let drafts: ParsedRowDraft[];
    if (input.csv !== undefined) {
      drafts = parseCsvToDrafts(input.csv);
    } else if (input.jsonText !== undefined) {
      drafts = parseJsonTextToDrafts(input.jsonText);
    } else if (input.rows !== undefined) {
      if (!Array.isArray(input.rows) || input.rows.length === 0) {
        throw new BadRequestException({
          code: 'INVALID_INPUT',
          message: 'rows must be a non-empty array.',
        });
      }
      drafts = parseRowObjectsToDrafts(input.rows);
    } else if (input.text !== undefined) {
      if (Buffer.byteLength(input.text, 'utf8') > MAX_IMPORT_BYTES) {
        throw new BadRequestException({
          code: 'INVALID_INPUT',
          message: 'Text payload exceeds 1 MiB limit.',
        });
      }
      const extracted = extractInputsFromText(input.text);
      if (extracted.length === 0) {
        throw new BadRequestException({
          code: 'INVALID_INPUT',
          message: 'No inputs found in text.',
        });
      }
      drafts = extracted.map((token, idx) => ({
        rowNumber: idx + 1,
        rawInput: token,
        variant: null,
        targetVnd: null,
        parseError: null,
      }));
    } else {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: 'Provide one of text, csv, jsonText, or rows.',
      });
    }

    if (drafts.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: `Import exceeds maximum of ${MAX_IMPORT_ROWS} rows.`,
      });
    }

    // Resolve unique short URLs once outside any DB transaction.
    const shortCache = new Map<string, { externalId: string | null; reason: string | null }>();
    const evaluated: Array<{
      rowNumber: number;
      sanitizedInput: string | null;
      externalId: string | null;
      shopId: string | null;
      selectionKey: string | null;
      variant: string | null;
      targetVnd: string | null;
      status: ImportRowStatus;
      reason: string | null;
      existingItemId: string | null;
    }> = [];

    for (const draft of drafts) {
      if (draft.parseError) {
        evaluated.push({
          rowNumber: draft.rowNumber,
          sanitizedInput: null,
          externalId: null,
          shopId: null,
          selectionKey: null,
          variant: draft.variant,
          targetVnd: draft.targetVnd,
          status: ImportRowStatus.INVALID,
          reason: draft.parseError,
          existingItemId: null,
        });
        continue;
      }

      const parsed = parseInput(draft.rawInput);
      if (parsed.kind === 'invalid') {
        evaluated.push({
          rowNumber: draft.rowNumber,
          sanitizedInput: null,
          externalId: null,
          shopId: null,
          selectionKey: null,
          variant: draft.variant,
          targetVnd: draft.targetVnd,
          status: ImportRowStatus.INVALID,
          reason: parsed.reason,
          existingItemId: null,
        });
        continue;
      }

      let externalId: string | null = null;
      let shopId: string | null = null;
      const sanitizedInput = parsed.sanitizedInput;

      if (parsed.kind === 'direct') {
        externalId = parsed.itemId;
        shopId = parsed.shopId;
      } else {
        let cached = shortCache.get(parsed.shortUrl);
        if (!cached) {
          try {
            const resolvedId = await this.provider.resolveShortUrl(parsed.shortUrl);
            const validId = normalizeItemId(resolvedId);
            cached = validId
              ? { externalId: validId, reason: null }
              : { externalId: null, reason: 'UNRESOLVED_SHORT_URL' };
          } catch (error) {
            cached = {
              externalId: null,
              reason: error instanceof ProviderError ? error.code : 'UNRESOLVED_SHORT_URL',
            };
          }
          shortCache.set(parsed.shortUrl, cached);
        }

        if (!cached.externalId) {
          evaluated.push({
            rowNumber: draft.rowNumber,
            sanitizedInput,
            externalId: null,
            shopId: null,
            selectionKey: null,
            variant: draft.variant,
            targetVnd: draft.targetVnd,
            status: ImportRowStatus.UNRESOLVED,
            reason: cached.reason ?? 'UNRESOLVED_SHORT_URL',
            existingItemId: null,
          });
          continue;
        }
        externalId = cached.externalId;
      }

      const selectionKey = computeSelectionKey(null, draft.variant);
      evaluated.push({
        rowNumber: draft.rowNumber,
        sanitizedInput,
        externalId,
        shopId,
        selectionKey,
        variant: draft.variant,
        targetVnd: draft.targetVnd,
        status: ImportRowStatus.NEW,
        reason: null,
        existingItemId: null,
      });
    }

    // Check existing watch items for this owner and deduplicate/detect conflicts within batch.
    const externalIds = [
      ...new Set(evaluated.map((r) => r.externalId).filter((x): x is string => Boolean(x))),
    ];
    const existingItems = externalIds.length
      ? await this.prisma.watchItem.findMany({
          where: {
            ownerId: actor.id,
            product: { platform: Platform.SHOPEE, externalId: { in: externalIds } },
          },
          include: { product: { select: { externalId: true } } },
        })
      : [];

    const existingByTarget = new Map<string, { id: string; lifecycle: WatchLifecycle }>();
    for (const item of existingItems) {
      existingByTarget.set(`${item.product.externalId}::${item.selectionKey}`, {
        id: item.id,
        lifecycle: item.lifecycle,
      });
    }

    const seenInBatch = new Map<string, { rowNumber: number; targetVnd: string | null }>();
    for (const row of evaluated) {
      if (row.status !== ImportRowStatus.NEW || !row.externalId || !row.selectionKey) continue;
      const targetKey = `${row.externalId}::${row.selectionKey}`;

      const existing = existingByTarget.get(targetKey);
      if (existing) {
        row.status = ImportRowStatus.DUPLICATE;
        row.existingItemId = existing.id;
        row.reason =
          existing.lifecycle === WatchLifecycle.DELETED ? 'existing_in_trash' : 'already_watched';
        continue;
      }

      const previousInBatch = seenInBatch.get(targetKey);
      if (previousInBatch) {
        if (
          previousInBatch.targetVnd &&
          row.targetVnd &&
          previousInBatch.targetVnd !== row.targetVnd
        ) {
          row.status = ImportRowStatus.CONFLICT;
          row.reason = `conflicting_target_with_row_${previousInBatch.rowNumber}`;
        } else {
          row.status = ImportRowStatus.DUPLICATE;
          row.reason = `duplicate_of_row_${previousInBatch.rowNumber}`;
        }
        continue;
      }

      seenInBatch.set(targetKey, { rowNumber: row.rowNumber, targetVnd: row.targetVnd });
    }

    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + PREVIEW_TTL_MS);
    const fingerprint = hashPayload(
      evaluated.map((r) => ({
        rowNumber: r.rowNumber,
        sanitizedInput: r.sanitizedInput,
        externalId: r.externalId,
        variant: r.variant,
        targetVnd: r.targetVnd,
        status: r.status,
      })),
    );

    const preview = await this.prisma.importPreview.create({
      data: {
        ownerId: actor.id,
        expiresAt,
        state: ImportPreviewState.OPEN,
        fingerprint,
        rows: {
          create: evaluated.map((r) => ({
            rowNumber: r.rowNumber,
            sanitizedInput: r.sanitizedInput,
            externalId: r.externalId,
            shopId: r.shopId,
            options: {
              ...(r.variant ? { variant: r.variant } : {}),
              ...(r.targetVnd ? { targetVnd: r.targetVnd } : {}),
            } as Prisma.InputJsonValue,
            itemId: r.existingItemId,
            status: r.status,
            reason: r.reason,
          })),
        },
      },
      include: { rows: { orderBy: { rowNumber: 'asc' } } },
    });

    const counts = {
      total: preview.rows.length,
      new: preview.rows.filter((r) => r.status === ImportRowStatus.NEW).length,
      duplicate: preview.rows.filter((r) => r.status === ImportRowStatus.DUPLICATE).length,
      invalid: preview.rows.filter((r) => r.status === ImportRowStatus.INVALID).length,
      unresolved: preview.rows.filter((r) => r.status === ImportRowStatus.UNRESOLVED).length,
      conflict: preview.rows.filter((r) => r.status === ImportRowStatus.CONFLICT).length,
    };

    return {
      previewId: preview.id,
      expiresAt: preview.expiresAt.toISOString(),
      fingerprint: preview.fingerprint,
      counts,
      rows: preview.rows.map((r) => ({
        rowNumber: r.rowNumber,
        sanitizedInput: r.sanitizedInput,
        externalId: r.externalId,
        status: r.status,
        reason: r.reason,
        itemId: r.itemId,
        options: r.options,
      })),
    };
  }

  async confirm(
    actor: Actor,
    previewId: string,
    input: ConfirmImportInput,
    idempotencyKey?: string,
  ) {
    const preview = await this.prisma.importPreview.findFirst({
      where: { id: previewId, ownerId: actor.id },
      include: { rows: { orderBy: { rowNumber: 'asc' } } },
    });
    if (!preview) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Import preview not found.' });
    }

    const requestHash = hashPayload({
      previewId: preview.id,
      fingerprint: preview.fingerprint,
      rowNumbers: [...new Set(input.rowNumbers)].sort((a, b) => a - b),
      defaults: input.defaults ?? {},
      overrides: input.overrides ?? {},
    });
    const requestKey = idempotencyKey
      ? `${actor.id}:IMPORT_CONFIRM:${preview.id}:${hashIdempotencyKey(idempotencyKey)}`
      : `${actor.id}:IMPORT_CONFIRM:${preview.id}`;

    // Replay check before expiry/confirm mutations.
    const existingJobByKey = await this.prisma.job.findUnique({
      where: { requestKey },
    });
    if (existingJobByKey) {
      if (existingJobByKey.ownerId !== actor.id) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Import preview not found.' });
      }
      if (existingJobByKey.requestHash !== requestHash) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'Idempotency-Key was reused with a different confirm payload.',
        });
      }
      return {
        jobId: existingJobByKey.id,
        state: existingJobByKey.state,
        totals: existingJobByKey.totals,
      };
    }

    const now = this.clock.now();
    if (
      preview.state === ImportPreviewState.EXPIRED ||
      preview.expiresAt.getTime() <= now.getTime()
    ) {
      await this.prisma.importPreview.updateMany({
        where: { id: preview.id, state: ImportPreviewState.OPEN },
        data: { state: ImportPreviewState.EXPIRED },
      });
      throw new UnprocessableEntityException({
        code: 'PREVIEW_EXPIRED',
        message: 'Import preview has expired. Create a new preview.',
      });
    }

    // Validate selected rowNumbers against preview row range.
    const validRowNumbers = new Set(preview.rows.map((r) => r.rowNumber));
    const uniqueSelected = [...new Set(input.rowNumbers)].sort((a, b) => a - b);
    if (uniqueSelected.length === 0) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: 'rowNumbers must contain at least one row number.',
      });
    }
    for (const rn of uniqueSelected) {
      if (!validRowNumbers.has(rn)) {
        throw new BadRequestException({
          code: 'INVALID_INPUT',
          message: `Row number ${rn} is out of range for this preview.`,
        });
      }
    }

    const selectedRows = preview.rows.filter((r) => uniqueSelected.includes(r.rowNumber));

    // Verify conflicts have explicit override if selected.
    for (const row of selectedRows) {
      if (row.status === ImportRowStatus.CONFLICT) {
        const override = input.overrides?.[String(row.rowNumber)];
        if (!override?.targetVnd) {
          throw new UnprocessableEntityException({
            code: 'CONFLICT_UNRESOLVED',
            message: `Row ${row.rowNumber} has conflicting targetVnd and requires an override.`,
          });
        }
      }
    }

    // Verify owned defaults before claiming preview.
    const defaultCollectionIds = input.defaults?.collectionIds?.length
      ? await this.collectionsService.verifyOwnedCollectionIds(
          actor.id,
          input.defaults.collectionIds,
        )
      : [(await this.collectionsService.ensureDefault(actor.id)).id];
    const defaultTagIds = input.defaults?.tagIds?.length
      ? await this.tagsService.verifyOwnedTagIds(actor.id, input.defaults.tagIds)
      : [];

    // Atomically claim the preview so concurrent confirms produce ONLY ONE job!
    let claimedJob: {
      id: string;
      state: JobState;
      totals: Prisma.JsonValue;
      newlyCreated: boolean;
    };
    try {
      claimedJob = await this.prisma.$transaction(async (tx) => {
        const locked = await tx.importPreview.findFirstOrThrow({
          where: { id: preview.id, ownerId: actor.id },
        });

        if (locked.state === ImportPreviewState.CONFIRMED && locked.confirmedJobId) {
          const existingJob = await tx.job.findUniqueOrThrow({
            where: { id: locked.confirmedJobId },
          });
          if (existingJob.requestHash !== requestHash) {
            throw new ConflictException({
              code: 'IDEMPOTENCY_CONFLICT',
              message: 'Preview was already confirmed with different parameters.',
            });
          }
          return {
            id: existingJob.id,
            state: existingJob.state,
            totals: existingJob.totals,
            newlyCreated: false,
          };
        }

        const uniqueProductExternalIds = [
          ...new Set(
            selectedRows
              .filter(
                (r) =>
                  r.externalId &&
                  r.status !== ImportRowStatus.INVALID &&
                  r.status !== ImportRowStatus.UNRESOLVED,
              )
              .map((r) => r.externalId!),
          ),
        ];

        const created = await tx.job.create({
          data: {
            ownerId: actor.id,
            kind: JobKind.IMPORT_CONFIRM,
            scopeKey: preview.id,
            requestKey,
            requestHash,
            state: JobState.RUNNING,
            startedAt: now,
            totals: {
              totalRows: selectedRows.length,
              uniqueProducts: uniqueProductExternalIds.length,
              completed: 0,
              succeeded: 0,
              pending: 0,
              failed: 0,
              skipped: 0,
            },
            items: {
              create: selectedRows.map((r, idx) => ({
                ordinal: idx + 1,
                sanitizedInput: r.sanitizedInput,
                status: JobItemStatus.PENDING,
              })),
            },
          },
        });

        const updated = await tx.importPreview.updateMany({
          where: { id: preview.id, state: ImportPreviewState.OPEN },
          data: {
            state: ImportPreviewState.CONFIRMED,
            confirmedJobId: created.id,
          },
        });

        if (updated.count === 0) {
          // Concurrent confirm won the race -> throw P2002-like rollback so we read the winner!
          throw new ConflictException({
            code: 'PREVIEW_RACE',
            message: 'Concurrent confirm race.',
          });
        }

        return {
          id: created.id,
          state: created.state,
          totals: created.totals,
          newlyCreated: true,
        };
      });
    } catch (error) {
      if (
        (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') ||
        (error instanceof ConflictException &&
          (error.getResponse() as { code?: string }).code === 'PREVIEW_RACE')
      ) {
        const winnerPreview = await this.prisma.importPreview.findUnique({
          where: { id: preview.id },
        });
        const winnerJob = winnerPreview?.confirmedJobId
          ? await this.prisma.job.findUnique({ where: { id: winnerPreview.confirmedJobId } })
          : await this.prisma.job.findUnique({ where: { requestKey } });
        if (winnerJob) {
          if (winnerJob.requestHash !== requestHash) {
            throw new ConflictException({
              code: 'IDEMPOTENCY_CONFLICT',
              message: 'Preview was already confirmed with different parameters.',
            });
          }
          return {
            jobId: winnerJob.id,
            state: winnerJob.state,
            totals: winnerJob.totals,
          };
        }
      }
      throw error;
    }

    if (!claimedJob.newlyCreated) {
      return {
        jobId: claimedJob.id,
        state: claimedJob.state,
        totals: claimedJob.totals,
      };
    }

    // Execute per-row transactions safely for the newly created job.
    const uniqueExternalIdsForHistory = new Set<string>();

    const jobItems = await this.prisma.jobItem.findMany({
      where: { jobId: claimedJob.id },
      orderBy: { ordinal: 'asc' },
    });

    for (let i = 0; i < selectedRows.length; i += 1) {
      const row = selectedRows[i]!;
      const jobItem = jobItems[i]!;

      if (row.status === ImportRowStatus.INVALID) {
        await this.prisma.jobItem.update({
          where: { id: jobItem.id },
          data: { status: JobItemStatus.FAILED, reason: row.reason ?? 'invalid_input' },
        });
        continue;
      }

      if (row.status === ImportRowStatus.UNRESOLVED || !row.externalId) {
        await this.prisma.jobItem.update({
          where: { id: jobItem.id },
          data: { status: JobItemStatus.UNRESOLVED, reason: row.reason ?? 'UNRESOLVED_SHORT_URL' },
        });
        continue;
      }

      const opts = (row.options ?? {}) as { variant?: string; targetVnd?: string };
      const override = input.overrides?.[String(row.rowNumber)];
      const effectiveVariant = override?.variant ?? opts.variant ?? null;
      const effectiveTargetStr = override?.targetVnd ?? opts.targetVnd ?? null;
      const effectiveTargetBigInt = effectiveTargetStr ? BigInt(effectiveTargetStr) : null;

      try {
        const resolved = await this.catalogService.resolveSubject({
          input: row.shopId
            ? `https://shopee.vn/product/${row.shopId}/${row.externalId}`
            : row.externalId,
          requestedVariant: effectiveVariant,
        });
        if (!resolved.resolved) {
          await this.prisma.jobItem.update({
            where: { id: jobItem.id },
            data: { status: JobItemStatus.FAILED, reason: resolved.reason },
          });
          continue;
        }

        const selectionKey = computeSelectionKey(null, effectiveVariant);
        const upsertResult = await this.prisma.$transaction(async (tx) => {
          const existing = await tx.watchItem.findUnique({
            where: {
              ownerId_productId_selectionKey: {
                ownerId: actor.id,
                productId: resolved.product.id,
                selectionKey,
              },
            },
          });

          if (existing) {
            if (existing.lifecycle === WatchLifecycle.DELETED) {
              return {
                status: 'skipped' as const,
                itemId: existing.id,
                reason: 'existing_in_trash',
              };
            }
            for (const colId of defaultCollectionIds) {
              await tx.membership.upsert({
                where: {
                  ownerId_itemId_collectionId: {
                    ownerId: actor.id,
                    itemId: existing.id,
                    collectionId: colId,
                  },
                },
                update: {},
                create: { ownerId: actor.id, itemId: existing.id, collectionId: colId },
              });
            }
            for (const tagId of defaultTagIds) {
              await tx.itemTag.upsert({
                where: { ownerId_itemId_tagId: { ownerId: actor.id, itemId: existing.id, tagId } },
                update: {},
                create: { ownerId: actor.id, itemId: existing.id, tagId },
              });
            }
            return {
              status: 'duplicate' as const,
              itemId: existing.id,
              reason: 'duplicate_merged',
            };
          }

          const createdItem = await tx.watchItem.create({
            data: {
              ownerId: actor.id,
              productId: resolved.product.id,
              subjectId: resolved.subject.id,
              selectionKey,
              requestedVariant: effectiveVariant,
              matchState: resolved.matchState as WatchMatchState,
              lifecycle: WatchLifecycle.TRACKING,
              priority: input.defaults?.priority ?? TrackingPriority.NORMAL,
              targetVnd: effectiveTargetBigInt,
              notifyEnabled: input.defaults?.notifyEnabled ?? true,
              saleOptIn: input.defaults?.saleOptIn ?? true,
            },
          });

          for (const colId of defaultCollectionIds) {
            await tx.membership.create({
              data: { ownerId: actor.id, itemId: createdItem.id, collectionId: colId },
            });
          }
          for (const tagId of defaultTagIds) {
            await tx.itemTag.create({
              data: { ownerId: actor.id, itemId: createdItem.id, tagId },
            });
          }

          return { status: 'created' as const, itemId: createdItem.id, reason: null };
        });

        uniqueExternalIdsForHistory.add(row.externalId);

        if (upsertResult.status === 'skipped') {
          await this.prisma.jobItem.update({
            where: { id: jobItem.id },
            data: {
              itemId: upsertResult.itemId,
              productId: resolved.product.id,
              status: JobItemStatus.SKIPPED,
              reason: upsertResult.reason,
            },
          });
        } else {
          // Check if series already has fresh current price; if not, leave PENDING (M6 runner will complete it).
          const series = await this.prisma.priceSeries.findFirst({
            where: { subjectId: resolved.subject.id },
          });
          const hasCurrentPrice = Boolean(series?.lastFreshPriceVnd);
          await this.prisma.jobItem.update({
            where: { id: jobItem.id },
            data: {
              itemId: upsertResult.itemId,
              productId: resolved.product.id,
              status: hasCurrentPrice ? JobItemStatus.SUCCEEDED : JobItemStatus.PENDING,
              reason:
                upsertResult.reason ?? (hasCurrentPrice ? null : 'awaiting_price_observation'),
            },
          });
        }
      } catch (error) {
        await this.prisma.jobItem.update({
          where: { id: jobItem.id },
          data: {
            status: JobItemStatus.FAILED,
            reason: error instanceof Error ? error.message.slice(0, 120) : 'row_failed',
          },
        });
      }
    }

    // Batch-sync current price observations via shared BatchRunner for PENDING job items.
    if (this.batchRunner) {
      const pendingItems = await this.prisma.jobItem.findMany({
        where: { jobId: claimedJob.id, status: JobItemStatus.PENDING, productId: { not: null } },
      });
      const pendingProductIds = [...new Set(pendingItems.map((p) => p.productId!))];
      if (pendingProductIds.length > 0) {
        const source = await this.prisma.dataSource.findUnique({
          where: { code: this.provider.code },
        });
        if (source) {
          const unitsToRun: string[] = [];
          await this.prisma.$transaction(async (tx) => {
            for (const productId of pendingProductIds) {
              const reserved = await this.batchRunner!.reserveFetchUnit(tx, {
                sourceId: source.id,
                productId,
                mode: FetchMode.CACHE_OK,
                dueAt: this.clock.now(),
              });
              if (!reserved.reused) unitsToRun.push(reserved.unitId);
              await tx.jobItem.updateMany({
                where: { jobId: claimedJob.id, productId, status: JobItemStatus.PENDING },
                data: { unitId: reserved.unitId },
              });
            }
          });
          if (unitsToRun.length > 0) {
            await this.batchRunner
              .runQueuedUnits(unitsToRun, { skipDemandCheck: true })
              .catch(() => undefined);
          }
          await this.batchRunner.reconcileJob(claimedJob.id);
        }
      }
    }

    // Batch-sync daily history for unique resolved product IDs outside transaction.
    if (uniqueExternalIdsForHistory.size > 0) {
      try {
        await this.dailyHistoryService.syncDailyHistory([...uniqueExternalIdsForHistory], {
          days: 90,
        });
      } catch {
        // History sync failure must not drop already persisted watch items.
      }
    }

    // Recompute final totals from persisted job items (preserving totalRows & uniqueProducts).
    const finalItems = await this.prisma.jobItem.findMany({ where: { jobId: claimedJob.id } });
    const finalSucceeded = finalItems.filter((i) => i.status === JobItemStatus.SUCCEEDED).length;
    const finalFailed = finalItems.filter(
      (i) => i.status === JobItemStatus.FAILED || i.status === JobItemStatus.UNRESOLVED,
    ).length;
    const finalSkipped = finalItems.filter((i) => i.status === JobItemStatus.SKIPPED).length;
    const finalPending = finalItems.filter(
      (i) => i.status === JobItemStatus.PENDING || i.status === JobItemStatus.RUNNING,
    ).length;
    const totalRows = selectedRows.length;
    const finalState: JobState =
      finalFailed === totalRows
        ? JobState.FAILED
        : finalFailed > 0 || finalPending > 0
          ? JobState.PARTIAL
          : JobState.SUCCEEDED;

    const finalTotals = {
      totalRows,
      uniqueProducts: uniqueExternalIdsForHistory.size,
      completed: finalSucceeded + finalFailed + finalSkipped,
      succeeded: finalSucceeded,
      pending: finalPending,
      failed: finalFailed,
      skipped: finalSkipped,
    };

    const updatedJob = await this.prisma.job.update({
      where: { id: claimedJob.id },
      data: {
        state: finalState,
        totals: finalTotals,
        finishedAt: this.clock.now(),
      },
    });

    return {
      jobId: updatedJob.id,
      state: updatedJob.state,
      totals: updatedJob.totals,
    };
  }
}
