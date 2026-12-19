# Deploying Million to Dokploy

## Quick Start

### 1. Prerequisites

- Dokploy instance running
- Free Helius API key from https://dashboard.helius.dev

### 2. Create Application in Dokploy

1. Go to Dokploy dashboard
2. Create new **Application**
3. Choose **Docker Compose** deployment
4. Connect your Git repository or upload files

### 3. Environment Variables

Set these in Dokploy's environment section:

#### Required

| Variable         | Description         | Example     |
| ---------------- | ------------------- | ----------- |
| `HELIUS_API_KEY` | Your Helius API key | `abc123...` |

#### Optional

| Variable             | Default | Description                                   |
| -------------------- | ------- | --------------------------------------------- |
| `ANALYSIS_MAX_PAGES` | `3`     | Depth of wallet analysis (1-10)               |
| `WEBHOOK_URL`        | -       | Public URL for webhooks (enables >25 wallets) |
| `WEBHOOK_SECRET`     | -       | Secret for webhook auth                       |

### 4. Deployment Options

#### Option A: Single Container (Recommended for simplicity)

Use `docker-compose.single.yml`:

```yaml
# In Dokploy, set compose file to: docker-compose.single.yml
```

This runs everything in one container on port 3001.

#### Option B: Two Containers (API + Web)

Use `docker-compose.yml`:

- **API**: Port 3001 (internal)
- **Web**: Port 80 (public, proxies to API)

### 5. Volumes

The deployment creates a persistent volume `million-data` for the SQLite database.
Your data survives container restarts and updates.

### 6. Domain Setup in Dokploy

1. Go to your application settings
2. Add domain: `million.yourdomain.com`
3. Enable HTTPS (Let's Encrypt)
4. Set port:
   - Single container: `3001`
   - Two containers: `80`

---

## Webhook Mode (Optional - for >25 wallets)

The websocket mode works for up to 25 followed wallets. For more:

### Using Dokploy's Domain

1. Set your domain in Dokploy
2. Add environment variables:
   ```
   WEBHOOK_URL=https://million.yourdomain.com
   WEBHOOK_SECRET=<random-string>
   ```
3. Redeploy

### Using Cloudflare Tunnel

1. Create tunnel at https://one.dash.cloudflare.com
2. Add environment variable:
   ```
   TUNNEL_TOKEN=<your-tunnel-token>
   ```
3. Point tunnel to `http://localhost:3001`

---

## Live Trading (⚠️ DANGEROUS)

> **WARNING**: This uses REAL SOL. You can lose everything.

### Setup

1. Generate keypair on your secure machine:

   ```bash
   solana-keygen new -o keypair.json
   ```

2. Get the public address:

   ```bash
   solana-keygen pubkey keypair.json
   ```

3. Fund the wallet with SOL (only what you can afford to lose)

4. Upload keypair to server securely (not in git!)

5. Set environment variables:

   ```
   EXECUTOR=local
   EXECUTOR_KEYPAIR_PATH=/app/keypair.json
   LOCAL_MAX_TRADE_SOL=0.25
   LOCAL_MIN_BALANCE_SOL=0.05
   ```

6. Mount the keypair file in docker-compose:
   ```yaml
   volumes:
     - /path/to/keypair.json:/app/keypair.json:ro
   ```

---

## Monitoring

### Health Check

```bash
curl https://million.yourdomain.com/api/health
# {"ok":true,"heliusConfigured":true}
```

### Logs

In Dokploy, view logs from the application dashboard.

### Database Backup

The SQLite database is at `/app/data/million.db` in the container.

To backup:

```bash
docker cp million-api:/app/data/million.db ./backup.db
```

---

## Troubleshooting

### "HELIUS_API_KEY is not set"

Add the environment variable in Dokploy settings.

### Webhooks not working

1. Check `WEBHOOK_URL` is publicly accessible
2. Check `WEBHOOK_SECRET` matches what Helius expects
3. Verify firewall allows incoming webhooks

### Database lost after restart

Ensure the volume is properly mounted:

```yaml
volumes:
  - million-data:/app/data
```

### High memory usage

Reduce `ANALYSIS_MAX_PAGES` to lower memory during analysis.

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                    Dokploy Host                      │
├─────────────────────────────────────────────────────┤
│  ┌───────────────┐      ┌───────────────────────┐  │
│  │   million     │      │    million-data       │  │
│  │   (Node.js)   │◄────►│    (SQLite volume)    │  │
│  │   Port 3001   │      └───────────────────────┘  │
│  └───────┬───────┘                                  │
│          │                                          │
│          ▼                                          │
│  ┌───────────────┐                                  │
│  │   Dokploy     │                                  │
│  │   Reverse     │◄──── HTTPS (Let's Encrypt)      │
│  │   Proxy       │                                  │
│  └───────────────┘                                  │
└─────────────────────────────────────────────────────┘
          │
          ▼
    External APIs:
    - Helius (Solana RPC)
    - DexScreener (prices)
    - Jupiter (swaps)
    - RugCheck (safety)
```

---

## Environment Variables Reference

| Variable                | Required | Default                     | Description                  |
| ----------------------- | -------- | --------------------------- | ---------------------------- |
| `HELIUS_API_KEY`        | ✅       | -                           | Helius API key               |
| `DATABASE_URL`          | ❌       | `file:/app/data/million.db` | SQLite path                  |
| `PORT`                  | ❌       | `3001`                      | Server port                  |
| `NODE_ENV`              | ❌       | `production`                | Environment                  |
| `ANALYSIS_MAX_PAGES`    | ❌       | `3`                         | Analysis depth               |
| `WEBHOOK_URL`           | ❌       | -                           | Public webhook URL           |
| `WEBHOOK_SECRET`        | ❌       | -                           | Webhook auth secret          |
| `TUNNEL_TOKEN`          | ❌       | -                           | Cloudflare tunnel token      |
| `EXECUTOR`              | ❌       | -                           | Set `local` for live trading |
| `EXECUTOR_KEYPAIR_PATH` | ❌       | `~/.million/keypair.json`   | Keypair path                 |
| `LOCAL_MAX_TRADE_SOL`   | ❌       | `0.25`                      | Max SOL per trade            |
| `LOCAL_MIN_BALANCE_SOL` | ❌       | `0.05`                      | Min balance reserve          |
