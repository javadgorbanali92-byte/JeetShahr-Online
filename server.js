"use strict";

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3000;

const MAX_PLAYERS = 3;
const ROOM = "room1";
const SERVER_ID = "1";
const MOVE_INTERVAL_MS = 40;

const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] },
  transports: ["polling", "websocket"],
  allowUpgrades: true,
  pingInterval: 25000,
  pingTimeout: 60000,
  connectTimeout: 30000
});

const players = new Map();

function cleanText(value, max = 180) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, "")
    .trim().slice(0, max);
}

function validNumber(value, min, max) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min && value <= max;
}

function publicPlayer(p) {
  return {
    id: p.id,
    playerId: p.id,
    name: p.name,
    x: p.x,
    y: p.y,
    z: p.z,
    rot: p.rot,
    yaw: p.rot,
    rotation: p.rot,
    moving: p.moving,
    running: p.running,
    jumping: p.jumping,
    action: p.action,
    skin: p.skin,
    seq: p.seq
  };
}

function getPlayers() {
  return [...players.values()].map(publicPlayer);
}

function roomPayload() {
  const list = getPlayers();
  return {
    server: SERVER_ID,
    room: ROOM,
    count: list.length,
    players: list,
    playerList: list,
    capacity: MAX_PLAYERS,
    maxPlayers: MAX_PLAYERS
  };
}

function sendRoomState(socket) {
  socket.emit("players:init", roomPayload());
}

app.get("/", (req, res) => {
  res.send("Jeet Shahr Online 3D Server is running");
});

app.get("/health", (req, res) => {
  res.json({
    status: "online",
    server: SERVER_ID,
    room: ROOM,
    players: players.size,
    capacity: MAX_PLAYERS,
    playerList: getPlayers()
  });
});

function joinPlayer(socket, data = {}) {
  if (socket.data.joined) {
    sendRoomState(socket);
    return;
  }

  if (players.size >= MAX_PLAYERS) {
    socket.emit("server:full", {
      count: players.size,
      capacity: MAX_PLAYERS
    });
    return;
  }

  const player = {
    id: socket.id,
    name: cleanText(data.name || "بازیکن", 18),
    x: 0,
    y: 0,
    z: 0,
    rot: 0,
    moving: false,
    running: false,
    jumping: false,
    action: "idle",
    skin: cleanText(data.skin || "red", 32),
    seq: 0
  };

  players.set(socket.id, player);
  socket.data.joined = true;
  socket.join(ROOM);

  socket.emit("joined-server", {
    id: socket.id,
    ...roomPayload()
  });

  socket.to(ROOM).emit("player:joined", publicPlayer(player));
  socket.to(ROOM).emit("player-joined", publicPlayer(player));

  sendRoomState(socket);
  socket.to(ROOM).emit("players:init", roomPayload());

  console.log("JOIN:", socket.id, players.size);
}

function movePlayer(socket, data) {
  if (!socket.data.joined || !data) return;

  const player = players.get(socket.id);
  if (!player) return;

  const now = Date.now();

  if (now - (socket.data.lastMove || 0) < MOVE_INTERVAL_MS) {
    return;
  }

  const x = data.x;
  const y = data.y;
  const z = data.z;

  const rot = data.yaw ?? data.rot ??
    (typeof data.rotation === "number"
      ? data.rotation
      : data.rotation?.y);

  if (
    !validNumber(x, -10000, 10000) ||
    !validNumber(y, -1000, 1000) ||
    !validNumber(z, -10000, 10000) ||
    !validNumber(rot, -100000, 100000)
  ) return;

  if (Number.isSafeInteger(data.seq) && data.seq <= player.seq) {
    return;
  }

  socket.data.lastMove = now;

  Object.assign(player, {
    x,
    y,
    z,
    rot,
    moving: data.moving === true,
    running: data.running === true,
    jumping: data.jumping === true,
    action: cleanText(data.action || "idle", 16),
    skin: cleanText(data.skin || player.skin, 32),
    seq: Number.isSafeInteger(data.seq)
      ? data.seq
      : player.seq + 1
  });

  const payload = publicPlayer(player);

  socket.to(ROOM).emit("player:moved", payload);
  socket.to(ROOM).emit("player-moved", payload);
}

function leavePlayer(socket) {
  const player = players.get(socket.id);
  if (!player) return;

  players.delete(socket.id);
  socket.data.joined = false;
  socket.leave(ROOM);

  const payload = {
    id: socket.id,
    playerId: socket.id
  };

  io.to(ROOM).emit("player:left", payload);
  io.to(ROOM).emit("player-left", payload);

  io.to(ROOM).emit("room-state", roomPayload());

  console.log("LEFT:", socket.id, players.size);
}

io.on("connection", socket => {
  console.log("CONNECTED:", socket.id);

  socket.data.joined = false;
  socket.data.lastMove = 0;

  socket.on("join-server", data => joinPlayer(socket, data));
  socket.on("player:join", data => joinPlayer(socket, data));

  socket.on("player:move", data => movePlayer(socket, data));
  socket.on("move", data => movePlayer(socket, data));

  socket.on("get-room-state", () => {
    if (socket.data.joined) sendRoomState(socket);
  });

  socket.on("leave-server", () => leavePlayer(socket));

  socket.on("disconnect", () => {
    leavePlayer(socket);
    console.log("DISCONNECTED:", socket.id);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("JEET SHAHR ONLINE 3D STARTED");
  console.log("PORT:", PORT);
  console.log("CAPACITY:", MAX_PLAYERS);
});
