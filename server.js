
'use strict';

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 10000;
const MAX_PLAYERS = 3;
const ROOM = '1';

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  transports: ['websocket', 'polling'],
  pingInterval: 25000,
  pingTimeout: 30000
});

const players = new Map();

app.get('/', (req, res) => {
  res.json({
    service: 'Jeet Shahr Multiplayer',
    online: true
  });
});

app.get('/health', (req, res) => {
  res.json({
    online: true,
    service: 'jeetshahr-online',
    room: ROOM,
    players: players.size,
    capacity: MAX_PLAYERS
  });
});

function cleanName(value) {
  return String(value || 'بازیکن')
    .replace(/[<>\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 18) || 'بازیکن';
}

function getState(p) {
  return {
    ...p,
    id: p.id
  };
}

function getRoomState() {
  const list = [...players.values()].map(getState);

  return {
    server: ROOM,
    room: ROOM,
    players: list,
    count: list.length,
    maxPlayers: MAX_PLAYERS,
    capacity: MAX_PLAYERS
  };
}

function broadcastCount() {
  io.to(ROOM).emit('server-count', {
    server: ROOM,
    count: players.size,
    maxPlayers: MAX_PLAYERS,
    capacity: MAX_PLAYERS
  });
}

function broadcastState() {
  io.to(ROOM).emit('room-state', getRoomState());
  broadcastCount();
}

function leave(socket) {
  if (!socket.data.joined) return;

  const old = players.get(socket.id);

  players.delete(socket.id);
  socket.data.joined = false;
  socket.leave(ROOM);

  if (old) {
    socket.to(ROOM).emit('player-left', {
      id: socket.id,
      name: old.name
    });

    broadcastState();
    console.log('LEFT:', old.name);
  }
}

io.on('connection', socket => {
  console.log('CONNECTED:', socket.id);

  socket.on('join-server', (data = {}) => {
    if (socket.data.joined) {
      socket.emit('joined-server', getRoomState());
      return;
    }

    if (String(data.server || ROOM) !== ROOM) {
      socket.emit('join-error', 'سرور نامعتبر است');
      return;
    }

    if (players.size >= MAX_PLAYERS) {
      socket.emit('server-full');
      socket.emit('room-full');
      return;
    }

    const player = {
      id: socket.id,
      name: cleanName(data.name || socket.handshake.auth?.name),
      x: 0,
      y: 0,
      z: 0,
      rot: 0,
      moving: false,
      running: false,
      jumping: false,
      sitting: false,
      inVehicle: false,
      vehicle: null,
      seq: 0
    };

    socket.join(ROOM);
    socket.data.joined = true;
    players.set(socket.id, player);

    const state = getRoomState();

    socket.emit('welcome', state);
    socket.emit('joined-server', state);
    socket.emit('join-success', state);

    socket.to(ROOM).emit('player-joined', getState(player));

    broadcastState();

    console.log('JOINED:', player.name);
  });

  socket.on('get-server-counts', () => {
    socket.emit('server-counts', [{
      server: ROOM,
      count: players.size,
      maxPlayers: MAX_PLAYERS,
      capacity: MAX_PLAYERS
    }]);
  });

  socket.on('get-room-state', () => {
    socket.emit('room-state', getRoomState());
  });

  socket.on('move', data => {
    if (!socket.data.joined || !data) return;

    const p = players.get(socket.id);
    if (!p) return;

    const number = (v, old) => {
      const n = Number(v);
      return Number.isFinite(n)
        ? Math.max(-10000, Math.min(10000, n))
        : old;
    };

    p.x = number(data.x, p.x);
    p.y = number(data.y, p.y);
    p.z = number(data.z, p.z);
    p.rot = number(data.rot, p.rot);

    p.moving = !!data.moving;
    p.running = !!data.running;
    p.jumping = !!data.jumping;
    p.sitting = !!data.sitting;
    p.inVehicle = !!data.inVehicle;

    p.vehicle = data.vehicle &&
      typeof data.vehicle === 'object'
      ? data.vehicle
      : null;

    p.seq = Number(data.seq) || p.seq;
    p.updatedAt = Date.now();

    socket.to(ROOM).volatile.emit(
      'player-moved',
      getState(p)
    );
  });

  socket.on('chat', data => {
    if (!socket.data.joined) return;

    const text = String(data?.text || '').trim().slice(0, 300);
    if (!text) return;

    const p = players.get(socket.id);
    if (!p) return;

    io.to(ROOM).emit('chat-message', {
      id: socket.id,
      name: p.name,
      text
    });
  });

  socket.on('leave-server', () => leave(socket));

  socket.on('disconnect', () => {
    leave(socket);
    console.log('DISCONNECTED:', socket.id);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('================================');
  console.log('JEET SHAHR ONLINE');
  console.log('ROOM:', ROOM);
  console.log('MAX PLAYERS:', MAX_PLAYERS);
  console.log('PORT:', PORT);
  console.log('================================');
});
