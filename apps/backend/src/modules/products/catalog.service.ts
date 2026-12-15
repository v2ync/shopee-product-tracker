import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  Platform,
  PriceKind,
  type PriceSeries,
  Prisma,
  type Product,
  ProductAvailability,
  type Shop,
  type Subject,
  SubjectKind,
  type Variant,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  buildCanonicalShopeeUrl,
  normalizeItemId,
  parseInput,
} from '../../providers/addlivetag/input';
import {
  PRICE_PROVIDER,
  type PriceProvider,
  ProviderError,
  type Quote,
} from '../../providers/price-provider';

export type SubjectMatchState = 'LISTING' | 'MATCHED' | 'UNRESOLVED';

export interface ProductMetadataPatch {
  shopId?: string | null;
  shopName?: string | null;
  productName?: string | null;
  canonicalUrl?: string | null;
  imageUrl?: string | null;
  category?: string | null;
  rating?: number | null;
  soldCount?: number | null;
  availability?: ProductAvailability;
  lastSeenAt?: Date;
}

export interface ResolveSubjectInput {
  input: string;
  platform?: Platform;
  variantExternalId?: string | null;
  variantLabel?: string | null;
  variantOptions?: Record<string, unknown>;
  requestedVariant?: string | null;
  metadata?: ProductMetadataPatch;
}

export type ResolveSubjectResult =
  | {
      resolved: true;
      platform: Platform;
      externalId: string;
      shopId: string | null;
      sanitizedInput: string;
      product: Product;
      subject: Subject;
      listingSubject: Subject;
      variant: Variant | null;
      matchState: SubjectMatchState;
      requestedVariant: string | null;
    }
  | {
      resolved: false;
      reason: string;
      sanitizedInput: string | null;
      shortUrl: string | null;
    };

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function nonEmptyString(value: string | null | undefined): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PRICE_PROVIDER) private readonly provider: PriceProvider,
  ) {}

  async resolveSubject(input: ResolveSubjectInput): Promise<ResolveSubjectResult> {
    const parsed = parseInput(input.input);
    if (parsed.kind === 'invalid') {
      return {
        resolved: false,
        reason: parsed.reason,
        sanitizedInput: null,
        shortUrl: null,
      };
    }

    let externalId: string;
    let parsedShopId: string | null = null;
    let canonicalUrl: string;
    const sanitizedInput = parsed.sanitizedInput;

    if (parsed.kind === 'short') {
      try {
        const resolvedId = await this.provider.resolveShortUrl(parsed.shortUrl);
        const validId = normalizeItemId(resolvedId);
        if (!validId) {
          return {
            resolved: false,
            reason: 'UNRESOLVED_SHORT_URL',
            sanitizedInput,
            shortUrl: parsed.shortUrl,
          };
        }
        externalId = validId;
        canonicalUrl = buildCanonicalShopeeUrl(externalId, null);
      } catch (error) {
        return {
          resolved: false,
          reason: error instanceof ProviderError ? error.code : 'UNRESOLVED_SHORT_URL',
          sanitizedInput,
          shortUrl: parsed.shortUrl,
        };
      }
    } else {
      externalId = parsed.itemId;
      parsedShopId = parsed.shopId;
      canonicalUrl = parsed.canonicalUrl;
    }

    const platform = input.platform ?? Platform.SHOPEE;
    const effectiveShopExternalId = normalizeItemId(input.metadata?.shopId) ?? parsedShopId ?? null;

    let shop: Shop | null = null;
    if (effectiveShopExternalId) {
      shop = await this.upsertShop(
        platform,
        effectiveShopExternalId,
        nonEmptyString(input.metadata?.shopName),
      );
    }

    const effectiveCanonicalUrl =
      nonEmptyString(input.metadata?.canonicalUrl) ??
      (effectiveShopExternalId
        ? buildCanonicalShopeeUrl(externalId, effectiveShopExternalId)
        : canonicalUrl);

    const product = await this.upsertProduct(platform, externalId, {
      shopDbId: shop?.id,
      name: nonEmptyString(input.metadata?.productName),
      canonicalUrl: effectiveCanonicalUrl,
      imageUrl: nonEmptyString(input.metadata?.imageUrl),
      category: nonEmptyString(input.metadata?.category),
      rating:
        typeof input.metadata?.rating === 'number' && Number.isFinite(input.metadata.rating)
          ? input.metadata.rating
          : undefined,
      soldCount:
        typeof input.metadata?.soldCount === 'number' &&
        Number.isInteger(input.metadata.soldCount) &&
        input.metadata.soldCount >= 0
          ? input.metadata.soldCount
          : undefined,
      availability: input.metadata?.availability,
      lastSeenAt: input.metadata?.lastSeenAt,
    });

    const listingSubject = await this.upsertListingSubject(product.id);

    const cleanVariantExternalId = normalizeItemId(input.variantExternalId);
    const cleanRequestedVariant = nonEmptyString(input.requestedVariant) ?? null;

    if (cleanVariantExternalId) {
      const variantLabel =
        nonEmptyString(input.variantLabel) ??
        cleanRequestedVariant ??
        `SKU ${cleanVariantExternalId}`;
      const variant = await this.upsertVariant(
        product.id,
        cleanVariantExternalId,
        variantLabel,
        input.variantOptions ?? {},
      );
      const variantSubject = await this.upsertVariantSubject(
        product.id,
        variant.id,
        cleanVariantExternalId,
      );
      return {
        resolved: true,
        platform,
        externalId,
        shopId: effectiveShopExternalId,
        sanitizedInput,
        product,
        subject: variantSubject,
        listingSubject,
        variant,
        matchState: 'MATCHED',
        requestedVariant: cleanRequestedVariant,
      };
    }

    if (cleanRequestedVariant) {
      return {
        resolved: true,
        platform,
        externalId,
        shopId: effectiveShopExternalId,
        sanitizedInput,
        product,
        subject: listingSubject,
        listingSubject,
        variant: null,
        matchState: 'UNRESOLVED',
        requestedVariant: cleanRequestedVariant,
      };
    }

    return {
      resolved: true,
      platform,
      externalId,
      shopId: effectiveShopExternalId,
      sanitizedInput,
      product,
      subject: listingSubject,
      listingSubject,
      variant: null,
      matchState: 'LISTING',
      requestedVariant: null,
    };
  }

  async applyProductMetadata(
    productId: string,
    patch: ProductMetadataPatch,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<Product> {
    const existing = await tx.product.findUniqueOrThrow({ where: { id: productId } });
    let shopDbId: string | undefined;
    const shopExternalId = normalizeItemId(patch.shopId);
    if (shopExternalId) {
      const shop = await this.upsertShop(
        existing.platform,
        shopExternalId,
        nonEmptyString(patch.shopName),
        tx,
      );
      shopDbId = shop.id;
    }

    const updateData: Prisma.ProductUpdateInput = {};
    if (shopDbId) updateData.shop = { connect: { id: shopDbId } };
    const name = nonEmptyString(patch.productName);
    if (name) updateData.name = name;
    const canonicalUrl = nonEmptyString(patch.canonicalUrl);
    if (canonicalUrl) updateData.canonicalUrl = canonicalUrl;
    const imageUrl = nonEmptyString(patch.imageUrl);
    if (imageUrl) updateData.imageUrl = imageUrl;
    const category = nonEmptyString(patch.category);
    if (category) updateData.category = category;
    if (typeof patch.rating === 'number' && Number.isFinite(patch.rating)) {
      updateData.rating = patch.rating;
    }
    if (
      typeof patch.soldCount === 'number' &&
      Number.isInteger(patch.soldCount) &&
      patch.soldCount >= 0
    ) {
      updateData.soldCount = patch.soldCount;
    }
    if (patch.availability) {
      updateData.availability = patch.availability;
    }
    if (patch.lastSeenAt) {
      updateData.lastSeenAt = patch.lastSeenAt;
    }

    if (Object.keys(updateData).length === 0) {
      return existing;
    }

    return tx.product.update({
      where: { id: productId },
      data: updateData,
    });
  }

  assertQuoteApplicableToSubject(subject: Pick<Subject, 'kind' | 'scopeKey'>, quote: Quote): void {
    if (subject.kind === SubjectKind.VARIANT) {
      const expectedSku = subject.scopeKey.startsWith('sku/')
        ? subject.scopeKey.slice('sku/'.length)
        : null;
      if (!quote.variantExternalId || quote.variantExternalId !== expectedSku) {
        throw new BadRequestException({
          code: 'VARIANT_PRICE_UNAVAILABLE',
          message: 'Cannot apply a listing-level or mismatched SKU quote to a VARIANT subject.',
        });
      }
    }
  }

  async ensureSeries(
    subjectId: string,
    sourceCode = 'ADDLIVETAG',
    priceKind: PriceKind = PriceKind.BASE,
    currency = 'VND',
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<PriceSeries> {
    const source = await tx.dataSource.findUniqueOrThrow({ where: { code: sourceCode } });
    const key = {
      subjectId_sourceId_priceKind_currency: {
        subjectId,
        sourceId: source.id,
        priceKind,
        currency,
      },
    };
    const existing = await tx.priceSeries.findUnique({ where: key });
    if (existing) return existing;

    try {
      return await tx.priceSeries.create({
        data: {
          subjectId,
          sourceId: source.id,
          priceKind,
          currency,
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return tx.priceSeries.findUniqueOrThrow({ where: key });
      }
      throw error;
    }
  }

  async upsertShop(
    platform: Platform,
    externalId: string,
    name?: string,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<Shop> {
    const key = { platform_externalId: { platform, externalId } };
    try {
      return await tx.shop.upsert({
        where: key,
        update: name ? { name } : {},
        create: { platform, externalId, name: name ?? null },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const existing = await tx.shop.findUniqueOrThrow({ where: key });
        if (name && existing.name !== name) {
          return tx.shop.update({ where: { id: existing.id }, data: { name } });
        }
        return existing;
      }
      throw error;
    }
  }

  private async upsertProduct(
    platform: Platform,
    externalId: string,
    patch: {
      shopDbId?: string;
      name?: string;
      canonicalUrl?: string;
      imageUrl?: string;
      category?: string;
      rating?: number;
      soldCount?: number;
      availability?: ProductAvailability;
      lastSeenAt?: Date;
    },
  ): Promise<Product> {
    const key = { platform_externalId: { platform, externalId } };
    const updateData: Prisma.ProductUpdateInput = {};
    if (patch.shopDbId) updateData.shop = { connect: { id: patch.shopDbId } };
    if (patch.name) updateData.name = patch.name;
    if (patch.canonicalUrl) updateData.canonicalUrl = patch.canonicalUrl;
    if (patch.imageUrl) updateData.imageUrl = patch.imageUrl;
    if (patch.category) updateData.category = patch.category;
    if (patch.rating !== undefined) updateData.rating = patch.rating;
    if (patch.soldCount !== undefined) updateData.soldCount = patch.soldCount;
    if (patch.availability) updateData.availability = patch.availability;
    if (patch.lastSeenAt) updateData.lastSeenAt = patch.lastSeenAt;

    try {
      return await this.prisma.product.upsert({
        where: key,
        update: updateData,
        create: {
          platform,
          externalId,
          shopId: patch.shopDbId ?? null,
          name: patch.name ?? null,
          canonicalUrl: patch.canonicalUrl ?? null,
          imageUrl: patch.imageUrl ?? null,
          category: patch.category ?? null,
          rating: patch.rating ?? null,
          soldCount: patch.soldCount ?? null,
          availability: patch.availability ?? ProductAvailability.PENDING,
          lastSeenAt: patch.lastSeenAt ?? null,
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const existing = await this.prisma.product.findUniqueOrThrow({ where: key });
        if (Object.keys(updateData).length > 0) {
          return this.prisma.product.update({
            where: { id: existing.id },
            data: updateData,
          });
        }
        return existing;
      }
      throw error;
    }
  }

  private async upsertListingSubject(productId: string): Promise<Subject> {
    const key = { productId_scopeKey: { productId, scopeKey: 'listing' } };
    try {
      return await this.prisma.subject.upsert({
        where: key,
        update: {},
        create: {
          productId,
          kind: SubjectKind.LISTING,
          variantId: null,
          scopeKey: 'listing',
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return this.prisma.subject.findUniqueOrThrow({ where: key });
      }
      throw error;
    }
  }

  private async upsertVariant(
    productId: string,
    externalId: string,
    label: string,
    options: Record<string, unknown>,
  ): Promise<Variant> {
    const key = { productId_externalId: { productId, externalId } };
    const jsonOptions = options as Prisma.InputJsonValue;
    try {
      return await this.prisma.variant.upsert({
        where: key,
        update: { label },
        create: {
          productId,
          externalId,
          label,
          options: jsonOptions,
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return this.prisma.variant.findUniqueOrThrow({ where: key });
      }
      throw error;
    }
  }

  private async upsertVariantSubject(
    productId: string,
    variantId: string,
    variantExternalId: string,
  ): Promise<Subject> {
    const scopeKey = `sku/${variantExternalId}`;
    const key = { productId_scopeKey: { productId, scopeKey } };
    try {
      return await this.prisma.subject.upsert({
        where: key,
        update: {},
        create: {
          productId,
          kind: SubjectKind.VARIANT,
          variantId,
          scopeKey,
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return this.prisma.subject.findUniqueOrThrow({ where: key });
      }
      throw error;
    }
  }
}
