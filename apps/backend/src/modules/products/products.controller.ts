import { Controller, Get, NotFoundException, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DailyHistoryService } from '../pricing/daily-history.service';
import { ListProductsQueryDto, ProductHistoryQueryDto } from './dto/products.dto';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dailyHistoryService: DailyHistoryService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List catalog products with optional filtering' })
  @ApiOkResponse({ description: 'Paginated catalog products' })
  async list(@Query() query: ListProductsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.ProductWhereInput = {};
    if (query.platform) where.platform = query.platform;
    if (query.externalId) where.externalId = query.externalId;
    if (query.q && query.q.trim()) {
      const term = query.q.trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { externalId: { equals: term } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: {
          shop: true,
          subjects: {
            include: {
              priceSeries: {
                include: {
                  source: true,
                  dailyPrices: {
                    orderBy: { priceDate: 'desc' },
                    take: 1,
                  },
                },
              },
            },
          },
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: items.map((product) => this.serializeProduct(product)),
      meta: { page, limit, total },
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get catalog product details, subjects, and latest quote summary' })
  @ApiOkResponse({ description: 'Product details' })
  @ApiNotFoundResponse({ description: 'Product not found' })
  async detail(@Param('id', ParseUUIDPipe) id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        shop: true,
        variants: true,
        subjects: {
          include: {
            priceSeries: {
              include: {
                source: true,
                dailyPrices: {
                  orderBy: { priceDate: 'desc' },
                  take: 1,
                },
              },
            },
          },
        },
      },
    });

    if (!product) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Product not found.',
      });
    }

    return {
      data: {
        ...this.serializeProduct(product),
        variants: product.variants.map((v) => ({
          id: v.id,
          externalId: v.externalId,
          label: v.label,
          options: v.options,
        })),
      },
    };
  }

  @Get(':id/history')
  @ApiOperation({ summary: 'Get product price history (daily or observed resolution)' })
  @ApiOkResponse({ description: 'Price history points, coverage, and statistics' })
  @ApiBadRequestResponse({ description: 'Invalid query or mismatched subjectId' })
  @ApiNotFoundResponse({ description: 'Product not found' })
  async history(@Param('id', ParseUUIDPipe) id: string, @Query() query: ProductHistoryQueryDto) {
    const data = await this.dailyHistoryService.getProductHistory(id, {
      subjectId: query.subjectId,
      source: query.source,
      kind: query.kind,
      resolution: query.resolution,
      from: query.from,
      to: query.to,
      days: query.days,
    });
    return { data };
  }

  private serializeProduct(
    product: Prisma.ProductGetPayload<{
      include: {
        shop: true;
        subjects: {
          include: {
            priceSeries: {
              include: {
                source: true;
                dailyPrices: true;
              };
            };
          };
        };
      };
    }>,
  ) {
    const listingSubject = product.subjects.find((s) => s.scopeKey === 'listing');
    const primarySeries = listingSubject?.priceSeries.find(
      (ps) => ps.source.code === 'ADDLIVETAG' && ps.priceKind === 'BASE' && ps.currency === 'VND',
    );
    const latestDaily = primarySeries?.dailyPrices[0] ?? null;

    return {
      id: product.id,
      platform: product.platform,
      externalId: product.externalId,
      name: product.name,
      canonicalUrl: product.canonicalUrl,
      imageUrl: product.imageUrl,
      category: product.category,
      rating: product.rating,
      soldCount: product.soldCount,
      availability: product.availability,
      lastSeenAt: product.lastSeenAt ? product.lastSeenAt.toISOString() : null,
      shop: product.shop
        ? {
            id: product.shop.id,
            externalId: product.shop.externalId,
            name: product.shop.name,
          }
        : null,
      subjects: product.subjects.map((s) => ({
        id: s.id,
        kind: s.kind,
        scopeKey: s.scopeKey,
        variantId: s.variantId,
      })),
      quote: primarySeries
        ? {
            scope: listingSubject!.kind,
            source: primarySeries.source.code,
            priceKind: primarySeries.priceKind,
            currency: primarySeries.currency,
            lastFreshPriceVnd: primarySeries.lastFreshPriceVnd
              ? primarySeries.lastFreshPriceVnd.toString()
              : null,
            lastFreshAt: primarySeries.lastFreshAt ? primarySeries.lastFreshAt.toISOString() : null,
            lastSuccessAt: primarySeries.lastSuccessAt
              ? primarySeries.lastSuccessAt.toISOString()
              : null,
            lastCheckAt: primarySeries.lastCheckAt ? primarySeries.lastCheckAt.toISOString() : null,
            lastStatus: primarySeries.lastStatus,
            latestDailyPriceVnd: latestDaily ? latestDaily.priceVnd.toString() : null,
            latestDailyDate: latestDaily ? latestDaily.priceDate.toISOString().slice(0, 10) : null,
            freshness: 'UNKNOWN',
          }
        : null,
    };
  }
}
