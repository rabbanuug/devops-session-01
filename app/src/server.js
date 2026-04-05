'use strict';

/**
 * @fileoverview Zero-dependency HTTP server for the DevOps practice project.
 *
 * Exposes three endpoints:
 *   - `GET /`        – JSON info payload (hostname, version, Node version)
 *   - `GET /health`  – Liveness probe; returns `{"status":"ok","uptime":<s>}`
 *   - `GET /metrics` – Prometheus text exposition (text/plain; version=0.0.4)
 *
 * All metrics are in-process counters/gauges accumulated since process start.
 * No external dependencies are used — the server relies only on Node.js built-ins.
 *
 * Environment variables:
 *   - `PORT`        {number}  Listening port. Defaults to 3000.
 *   - `APP_VERSION` {string}  Version string returned by `GET /`. Defaults to "0.1.0".
 *
 * @module server
 */

const http = require('http');
const os   = require('os');

// ── Metrics state ─────────────────────────────────────────────────────────────

/** @type {number} Total HTTP requests received since process start (all methods, all paths). */
let requestCount = 0;

/** @type {number} Total HTTP error responses (4xx and 5xx) issued since process start. */
let errorCount   = 0;

/** @type {number} Unix timestamp (milliseconds) captured at module load — used to compute uptime. */
const startTime  = Date.now();

// ── Request handler ───────────────────────────────────────────────────────────

/**
 * Handles all incoming HTTP requests and dispatches by URL path.
 *
 * Routing table:
 * | Method | Path       | Status | Body                                        |
 * |--------|------------|--------|---------------------------------------------|
 * | GET    | `/`        | 200    | `{hostname, version, node}`                 |
 * | GET    | `/health`  | 200    | `{status: "ok", uptime: <seconds>}`         |
 * | GET    | `/metrics` | 200    | Prometheus text format (see metrics section)|
 * | GET    | `*`        | 404    | `{error: "Not Found"}`                      |
 * | !GET   | `*`        | 405    | `{error: "Method Not Allowed"}`             |
 *
 * Side effects:
 * - Increments {@link requestCount} on every invocation.
 * - Increments {@link errorCount} on every 4xx or 5xx response, and on uncaught exceptions.
 *
 * @param {http.IncomingMessage} req - The incoming request object provided by `http.createServer`.
 * @param {http.ServerResponse}  res - The outgoing response object provided by `http.createServer`.
 * @returns {void}
 *
 * @example
 * // Used internally by http.createServer — not called directly.
 * const server = http.createServer(handleRequest);
 */
function handleRequest(req, res) {
  requestCount++;

  try {
    if (req.method !== 'GET') {
      errorCount++;
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Method Not Allowed' }));
      return;
    }

    switch (req.url) {
      case '/':
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          hostname: os.hostname(),
          version:  process.env.APP_VERSION || '0.1.0',
          node:     process.version,
          project:  'devops-practice-project',
          uptime:   Math.floor((Date.now() - startTime) / 1000),
          message:  '🚀 CI/CD Pipeline SUCCESS! Auto-deployed!',
          timestamp: new Date().toISOString(),
        }));
        break;

      case '/health':
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: 'ok',
          uptime: Math.floor((Date.now() - startTime) / 1000),
        }));
        break;

      /**
       * Prometheus text exposition format (version 0.0.4).
       *
       * Metrics emitted:
       * - `http_requests_total`       {counter} All requests received.
       * - `http_errors_total`         {counter} All 4xx/5xx responses.
       * - `app_uptime_seconds`        {gauge}   Seconds since process start.
       * - `nodejs_heap_used_bytes`    {gauge}   V8 heap currently in use.
       * - `nodejs_heap_total_bytes`   {gauge}   Total V8 heap allocated.
       */
      case '/metrics': {
        const uptimeSec   = (Date.now() - startTime) / 1000;
        const heapUsed    = process.memoryUsage().heapUsed;
        const heapTotal   = process.memoryUsage().heapTotal;
        const payload = [
          '# HELP http_requests_total Total HTTP requests received',
          '# TYPE http_requests_total counter',
          `http_requests_total ${requestCount}`,
          '',
          '# HELP http_errors_total Total HTTP error responses',
          '# TYPE http_errors_total counter',
          `http_errors_total ${errorCount}`,
          '',
          '# HELP app_uptime_seconds Application uptime in seconds',
          '# TYPE app_uptime_seconds gauge',
          `app_uptime_seconds ${uptimeSec.toFixed(3)}`,
          '',
          '# HELP nodejs_heap_used_bytes Node.js heap memory used',
          '# TYPE nodejs_heap_used_bytes gauge',
          `nodejs_heap_used_bytes ${heapUsed}`,
          '',
          '# HELP nodejs_heap_total_bytes Node.js heap memory total',
          '# TYPE nodejs_heap_total_bytes gauge',
          `nodejs_heap_total_bytes ${heapTotal}`,
          '',
        ].join('\n');
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4' });
        res.end(payload);
        break;
      }

      default:
        errorCount++;
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Not Found' }));
    }
  } catch (err) {
    errorCount++;
    console.error('[ERROR]', err.message);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Internal Server Error' }));
  }
}

// ── Server bootstrap ──────────────────────────────────────────────────────────

/**
 * Listening port resolved from the `PORT` environment variable.
 * Falls back to 3000 if the variable is absent or empty.
 *
 * @type {number}
 */
const PORT = parseInt(process.env.PORT || '3000', 10);

const server = http.createServer(handleRequest);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[INFO] Server listening on port ${PORT}`);
});

// ── Graceful shutdown ─────────────────────────────────────────────────────────

/**
 * Initiates a graceful shutdown of the HTTP server.
 *
 * Stops accepting new connections, then waits for in-flight requests to drain
 * before exiting with code 0. If draining does not complete within 10 seconds
 * (e.g. a load balancer is holding keep-alive connections open), the process
 * forcibly exits with code 1.
 *
 * Called by the SIGTERM and SIGINT signal handlers registered below.
 *
 * @param {string} signal - The OS signal name that triggered the shutdown
 *   (e.g. `'SIGTERM'` from Docker/Kubernetes, `'SIGINT'` from Ctrl-C).
 * @returns {void}
 */
function shutdown(signal) {
  console.log(`[INFO] Received ${signal}, shutting down gracefully`);
  server.close(() => {
    console.log('[INFO] HTTP server closed');
    process.exit(0);
  });
  // Force exit if connections don't drain within 10 s
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
