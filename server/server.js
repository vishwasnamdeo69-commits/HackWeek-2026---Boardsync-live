/**
 * BoardSync — Server Entry Point
 * -------------------------------
 * Phase 1 scope: serve the static client and stand up the Socket.IO
 * connection architecture. No drawing data is broadcast or synchronized
 * yet — that begins in Phase 2. This file only wires the HTTP server,
 * the static file server, and hands the raw `io` instance off to
 * socket.js, which owns all connection-lifecycle logic.
 */

const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const registerSocketHandlers = require('./socket');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});

// Serve the static client from /public
app.use(express.static(path.join(__dirname, '..', 'public')));

// Lightweight health check — useful for future deploy tooling
app.get('/healthz', (_req, res) => {
  res.json({ status: 'ok', service: 'boardsync', phase: 1 });
});

registerSocketHandlers(io);

server.listen(PORT, () => {
  console.log(`\n  BoardSync server running`);
  console.log(`  ➜  http://localhost:${PORT}\n`);
});
