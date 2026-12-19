# Multi-stage build for million whale deck
# Stage 1: Build
FROM node:24-alpine AS builder

WORKDIR /app

# Install build dependencies
RUN apk add --no-cache python3 make g++

# Copy package files
COPY package*.json ./
COPY apps/api/package*.json ./apps/api/
COPY apps/web/package*.json ./apps/web/
COPY packages/shared/package*.json ./packages/shared/

# Install dependencies
RUN npm ci --ignore-scripts

# Copy source
COPY . .

# Build shared package
RUN npm run build -w packages/shared

# Build API
RUN npm run build -w apps/api

# Build Web (static files)
RUN npm run build -w apps/web

# Generate Prisma client
RUN cd apps/api && npx prisma generate

# Stage 2: Production
FROM node:24-alpine AS production

WORKDIR /app

# Install runtime dependencies only
RUN apk add --no-cache sqlite

# Create non-root user
RUN addgroup -g 1001 -S million && \
    adduser -S million -u 1001 -G million

# Copy built assets from builder
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/web/dist ./apps/web/dist
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/package.json ./packages/shared/

# Create data directory for SQLite
RUN mkdir -p /app/data && chown -R million:million /app

USER million

# Environment
ENV NODE_ENV=production
ENV PORT=3001
ENV DATABASE_URL="file:/app/data/million.db"

EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:3001/api/health || exit 1

# Start API server
CMD ["sh", "-c", "cd apps/api && npx prisma db push --skip-generate && node dist/main.js"]
