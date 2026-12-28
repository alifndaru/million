import { Module } from '@nestjs/common';
import { ConsensusService } from '../analysis/consensus.service';
import { DexScreenerService } from '../analysis/dexscreener.service';
import { HeliusService } from '../analysis/helius.service';
import { RugcheckService } from '../screener/rugcheck.service';
import { JupiterService } from '../analysis/jupiter.service';
import { TokenCheckService } from '../screener/token-check.service';
import { PrismaService } from '../prisma.service';
import { GemsController } from './gems.controller';
import { GemsService } from './gems.service';
import { OutcomeService } from '../tokens/outcome.service';

@Module({
  controllers: [GemsController],
  providers: [GemsService, OutcomeService, ConsensusService, TokenCheckService, DexScreenerService, RugcheckService,
    JupiterService, HeliusService, PrismaService],
  // one GemsService for the whole app: its `running` guard must see every run,
  // including the ones the crawler starts
  exports: [GemsService],
})
export class GemsModule {}
