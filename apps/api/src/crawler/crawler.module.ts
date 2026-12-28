import { Module } from '@nestjs/common';
import { ConsensusService } from '../analysis/consensus.service';
import { OwnersService } from '../analysis/owners.service';
import { DexScreenerService } from '../analysis/dexscreener.service';
import { HeliusService } from '../analysis/helius.service';
import { TokenMetaService } from '../analysis/token-meta.service';
import { RugcheckService } from '../screener/rugcheck.service';
import { JupiterService } from '../analysis/jupiter.service';
import { TokenCheckService } from '../screener/token-check.service';
import { DiscoveryService } from '../discovery/discovery.service';
import { GemsModule } from '../gems/gems.module';
import { WalletsService } from '../wallets/wallets.service';
import { PrismaService } from '../prisma.service';
import { CrawlerController } from './crawler.controller';
import { CrawlerService } from './crawler.service';
import { MoversService } from '../analysis/movers.service';

import { TokensService } from '../tokens/tokens.service';
import { EventsBusModule } from '../common/events.bus';

@Module({
  imports: [EventsBusModule, GemsModule],
  controllers: [CrawlerController],
  providers: [
    CrawlerService,
    MoversService,
    TokensService,

    DiscoveryService,
    WalletsService,
    ConsensusService,
    OwnersService,
    TokenCheckService,
    TokenMetaService,
    DexScreenerService,
    RugcheckService,
    JupiterService,
    HeliusService,
    PrismaService,
  ],
})
export class CrawlerModule {}
