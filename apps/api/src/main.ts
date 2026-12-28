import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { Request, Response, NextFunction } from 'express';
import express from 'express';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { AuthMiddleware } from './auth/auth.middleware';
import { ConfigService } from '@nestjs/config';

// The tunnel exists to deliver ONE thing: Helius webhooks. Tunnel traffic gets
// exactly that path and nothing else — the app itself stays local-only, because
// it has no auth and its config endpoint can switch on live trading. Cloudflare
// stamps cf-ray; ngrok and most other tunnels/reverse proxies stamp
// X-Forwarded-*. Vite's dev proxy stamps neither, so the local deck still works.
//
// Only enforced when TUNNEL_GUARD=1. Dokploy/Traefik also stamps X-Forwarded-*,
// so with the guard always on, every public request except the webhook 404s.
const TUNNEL_ALLOWED = '/api/live/webhook';
const viaTunnel = (req: Request) =>
  Boolean(req.headers['cf-ray'] || req.headers['x-forwarded-for'] || req.headers['x-forwarded-host']);

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableCors({ origin: true, credentials: true });

  // Cookie parser for auth
  app.use(cookieParser());

  // Auth middleware
  const configService = app.get(ConfigService);
  const authMiddleware = new AuthMiddleware(configService);
  app.use(authMiddleware.use.bind(authMiddleware));

  if (process.env.TUNNEL_GUARD === '1') {
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (viaTunnel(req) && req.path !== TUNNEL_ALLOWED) return res.status(404).end();
      next();
    });
  }

  // Single-container deployment: serve the built web UI from the same origin.
  const publicPath = process.env.PUBLIC_DIR;
  if (publicPath && existsSync(publicPath)) {
    app.use(express.static(publicPath));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method === 'GET' && !req.path.startsWith('/api')) {
        res.sendFile(join(publicPath, 'index.html'));
      } else {
        next();
      }
    });
  }

  await app.listen(Number(process.env.PORT ?? 3002), '0.0.0.0');
}
bootstrap();
