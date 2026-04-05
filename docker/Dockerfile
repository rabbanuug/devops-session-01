# ── Stage 1: Builder ──────────────────────────────────────────────────────────
# alpine for a lean build env; explicit patch version for reproducibility
FROM node:20.11-alpine AS builder

WORKDIR /app

# Install only what npm-ci needs for native addon compilation.
# Zero deps in this project, but included for completeness when deps are added.
RUN apk add --no-cache python3 make g++

# Dependency manifests first — preserves layer cache across source changes
COPY app/package.json ./package.json

# npm install: project has zero dependencies — no package-lock.json yet
RUN npm install --omit=dev || true
# Ensure node_modules exists even with zero dependencies
RUN mkdir -p node_modules

# Source last — busts cache only on code changes
COPY app/src/ ./src/

# ── Stage 2: Runtime (distroless) ─────────────────────────────────────────────
# No shell, no package manager, minimal attack surface
FROM gcr.io/distroless/nodejs20-debian12

LABEL maintainer="golam@example.com" \
      version="0.1.0" \
      description="DevOps practice Node.js application" \
      org.opencontainers.image.source="https://github.com/rabbanuug/devops-practice-project"

WORKDIR /app

# Selective COPY — only runtime artifacts, never COPY . .
COPY --from=builder /app/package.json  ./package.json
COPY --from=builder /app/node_modules  ./node_modules
COPY --from=builder /app/src           ./src

# distroless has built-in nonroot (uid=65532) — no adduser needed
USER nonroot

EXPOSE 3000

# Health check using Node.js inline HTTP — no curl/wget in distroless
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["/nodejs/bin/node", "-e", \
       "require('http').get('http://localhost:3000/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"]

# Exec form — signals reach the process directly, not via sh wrapper
ENTRYPOINT ["/nodejs/bin/node", "src/server.js"]
