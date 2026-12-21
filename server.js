
'use strict';

const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 10000;
const ROOM = 'main';
const MAX_PLAYERS = 3;

const players = new Map();

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  transports: ['polling', 'websocket'],
  pingInterval: 25000,
  pingTimeout: 30000,
  connectTimeout: 45000
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (req, res) => {
  res.json({
    online: true,
    service: 'three-player-3d-game',
    room: ROOM,
    players: players.size,
    capacity: MAX_PLAYERS
  });
});

app.get('/config', (req, res) => {
  res.json({
    room: ROOM,
    capacity: MAX_PLAYERS
  });
});

function cleanName(value) {
  return String(value || 'بازیکن')
    .replace(/[<>\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 18) || 'بازیکن';
}

const allowedSkins = [
  'blue', 'red', 'green',
  'purple', 'gold', 'dark'
];

function cleanSkin(value) {
  return allowedSkins.includes(value) ? value : 'blue';
}

function safeNumber(value, fallback, min, max) {
  const n = Number(value);

  if (!Number.isFinite(n)) return fallback;

  return Math.max(min, Math.min(max, n));
}

function broadcastPlayers() {
  const list = Array.from(players.values());

  io.to(ROOM).emit('players', list);

  io.to(ROOM).emit('count', {
    count: list.length,
    capacity: MAX_PLAYERS
  });
}

io.on('connection', (socket) => {
  console.log('Connected:', socket.id);

  socket.on('join', (data = {}, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};

    if (socket.data.joined) {
      return reply({
        ok: true,
        id: socket.id,
        players: Array.from(players.values()),
        count: players.size,
        capacity: MAX_PLAYERS
      });
    }

    if (players.size >= MAX_PLAYERS) {
      return reply({
        ok: false,
        error: 'ظرفیت سرور تکمیل است (۳ از ۳).'
      });
    }

    const player = {
      id: socket.id,
      name: cleanName(data.name),
      skin: cleanSkin(data.skin),
      x: safeNumber(data.x, 0, -100, 100),
      z: safeNumber(data.z, 0, -100, 100),
      yaw: 0,
      action: 'idle',
      updatedAt: Date.now()
    };

    socket.join(ROOM);
    socket.data.joined = true;

    players.set(socket.id, player);

    // تأیید ورود برای بازی
    reply({
      ok: true,
      id: socket.id,
      players: Array.from(players.values()),
      count: players.size,
      capacity: MAX_PLAYERS
    });

    broadcastPlayers();

    console.log('Player joined:', player.name);
  });

  socket.on('move', (data = {}) => {
    if (!socket.data.joined) return;

    const player = players.get(socket.id);
    if (!player) return;

    player.x = safeNumber(data.x, player.x, -100, 100);
    player.z = safeNumber(data.z, player.z, -100, 100);
    player.yaw = safeNumber(
      data.yaw, player.yaw, -Math.PI * 4, Math.PI * 4
    );

    player.skin = cleanSkin(data.skin || player.skin);

    const actions = [
      'idle', 'walk', 'run', 'jump', 'wave'
    ];

    player.action = actions.includes(data.action)
      ? data.action
      : 'idle';

    player.updatedAt = Date.now();

    socket.to(ROOM).volatile.emit('player-moved', player);
  });

  socket.on('skin-change', (data = {}) => {
    if (!socket.data.joined) return;

    const player = players.get(socket.id);
    if (!player) return;

    player.skin = cleanSkin(data.skin);

    io.to(ROOM).emit('player-moved', player);
  });

  socket.on('disconnect', (reason) => {
    if (players.delete(socket.id)) {
      console.log('Player disconnected:', socket.id, reason);
      broadcastPlayers();
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('================================');
  console.log('3D Multiplayer Server Started');
  console.log('Room:', ROOM);
  console.log('Capacity:', MAX_PLAYERS);
  console.log('Port:', PORT);
  console.log('================================');
});
