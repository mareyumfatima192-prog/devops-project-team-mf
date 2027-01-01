#!/usr/bin/env node

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { loadConfig } = require('./config');
const { visitCounter } = require('./db');
const { version } = require('../package.json');

function log(fields) {
  console.log(JSON.stringify({ time: new Date().toISOString(), ...fields }));
}

function createServer(config, counter = null) {
  return http.createServer((req, res) => {
    const started = Date.now();

    res.on('finish', () => log({
      method: req.method,
      path: req.url,
      status: res.statusCode,
      ms: Date.now() - started,
    }));

    const { pathname } = new URL(req.url, 'http://localhost');

    if (pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        status: 'ok',
        version,
        env: config.appEnv,
      }));
      return;
    }

    if (pathname === '/visits') {
      if (!counter) {
        res.writeHead(503, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'database unavailable' }));
        return;
      }

      counter.hit().then((visits) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          visits,
          served_by: os.hostname(),
        }));
      }).catch((err) => {
        log({ msg: 'database error', error: err.message });
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'database error' }));
      });
      return;
    }

    if (pathname === '/') {
      fs.readdir(config.siteDir, (err, names) => {
        const pages = (names || []).filter((n) => n.endsWith('.html'));
        const links = pages.map(
          (p) => `<p><a href="/${p}">${p}</a></p>`,
        );
        sendHtml(res, links.join('\n'));
      });
      return;
    }

    const name = path.basename(pathname);

    fs.readFile(path.join(config.siteDir, name), (err, body) => {
      if (err || !name.endsWith('.html')) {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('not found\n');
        return;
      }

      sendHtml(res, body);
    });
  });
}

function sendHtml(res, body) {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(body);
}

function start(config, counter = null) {
  const server = createServer(config, counter);

  server.listen(config.port, () => log({
    msg: 'listening',
    port: server.address().port,
    env: config.appEnv,
    startup_ms: Math.round(process.uptime() * 1000),
  }));

  return server;
}

function shutdown(server, signal, counter = null) {
  log({ msg: 'shutting down', signal });
  server.close(async () => {
    if (counter) await counter.end();
    log({ msg: 'stopped' });
  });
}

module.exports = { createServer, start, shutdown };

if (require.main === module) {
  let config;

  try {
    config = loadConfig();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  async function boot() {
    let counter = null;

    if (config.dbUrl) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: config.dbUrl });

  // Without this handler, losing an idle connection crashes the process.
  // The pool opens a new connection on the next query, so only log it.
  pool.on('error', (err) => log({
    msg: 'database connection lost',
    error: err.message,
  }));

  counter = visitCounter(pool);
      try {
        await counter.init();
      } catch (err) {
        console.error('Database initialization failed:', err.message);
        await counter.end();
        process.exit(1);
      }
    }

    const server = start(config, counter);
    process.on('SIGTERM', () => shutdown(server, 'SIGTERM', counter));
    process.on('SIGINT', () => shutdown(server, 'SIGINT', counter));
  }

  boot().catch((err) => {
    console.error('Application startup failed:', err);
    process.exitCode = 1;
  });
}
