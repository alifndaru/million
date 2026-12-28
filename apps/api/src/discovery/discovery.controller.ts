import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { SolAddressSchema } from '@million/shared';
import { ZodPipe } from '../zod.pipe';
import { DiscoveryService } from './discovery.service';

const QuerySchema = z.object({
  minSol: z.coerce.number().nonnegative().default(5),
  pages: z.coerce.number().int().min(1).max(50).default(3),
  mode: z.enum(['recent', 'deep']).default('recent'),
  sinceDays: z.coerce.number().min(1).max(365).default(30),
  buckets: z.coerce.number().int().min(6).max(96).default(24),
});

const EarlyRankingQuerySchema = z.object({
  minTokens: z.coerce.number().int().min(1).max(100).default(2),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const EarlyQuerySchema = z.object({
  minSol: z.coerce.number().nonnegative().default(1),
  pages: z.coerce.number().int().min(1).max(20).default(3),
  maxIndexCalls: z.coerce.number().int().min(1).max(200).default(40),
});

@Controller('discovery')
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Get('early-ranking')
  earlyRanking(@Query(new ZodPipe(EarlyRankingQuerySchema)) query: { minTokens: number; limit: number }) {
    return this.discovery.earlyRanking(query.minTokens, query.limit);
  }

  @Get('token/:mint/early')
  early(
    @Param('mint', new ZodPipe(SolAddressSchema)) mint: string,
    @Query(new ZodPipe(EarlyQuerySchema)) query: { minSol: number; pages: number; maxIndexCalls: number },
  ) {
    return this.discovery.early(mint, query.minSol, query.pages, query.maxIndexCalls);
  }

  @Get('token/:mint')
  find(
    @Param('mint', new ZodPipe(SolAddressSchema)) mint: string,
    @Query(new ZodPipe(QuerySchema)) query: { minSol: number; pages: number; mode: 'recent' | 'deep'; sinceDays: number; buckets: number },
  ) {
    return this.discovery.find(mint, query.minSol, query.pages, query.mode, query.sinceDays, query.buckets);
  }
}
