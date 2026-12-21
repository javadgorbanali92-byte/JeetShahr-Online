
"use strict";

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 3000;
const ROOM = "room1";
const MAX_PLAYERS = 3;

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  },
  transports: ["websocket", "polling"],
  pingInterval: 25000,
  pingTimeout: 60000
});

const players = new Map();
const sessions = new Map();

function getPlayers() {
  return [...players.values()];
}

function sendCounts() {
  io.to(ROOM).emit("server-count", {
    count: players.size,
    players: players.size,
    capacity: MAX_PLAYERS
  });
}

function removePlayer(socket, reason = "disconnect") {
  const player = players.get(socket.id);
  if (!player) return;

  players.delete(socket.id);

  if (player.clientKey &&
      sessions.get(player.clientKey) === socket.id) {
    sessions.delete(player.clientKey);
  }

  socket.data.joined = false;
  socket.leave(ROOM);

  io.to(ROOM).emit("player:left", {
    id: socket.id,
    playerId: socket.id,
    reason
  });

  io.to(ROOM).emit("player-left", {
    id: socket.id,
    playerId: socket.id
  });

  sendCounts();
}

app.get("/", (req, res) => {
  res.send("Jeet Shahr Online 3D Server Running");
});

app.get("/health", (req, res) => {
  res.json({
    status: "online",
    server: "1",
    room: ROOM,
    players: players.size,
    capacity: MAX_PLAYERS,
    sockets: io.engine.clientsCount,
    playerList: getPlayers(),
    time: new Date().toISOString()
  });
});

io.on("connection", socket => {
  socket.data.joined = false;
  socket.data.lastMove = 0;

  function joinGame(data = {}) {
    if (socket.data.joined) return;

    const clientKey = String(
      data.clientKey ||
      socket.handshake.auth?.clientKey ||
      ""
    ).slice(0, 100);

    if (clientKey && sessions.has(clientKey)) {
      const oldId = sessions.get(clientKey);
      const oldSocket = io.sockets.sockets.get(oldId);

      if (oldSocket && oldSocket.id !== socket.id) {
        removePlayer(oldSocket, "reconnected");
        oldSocket.disconnect(true);
      }
    }

    if (players.size >= MAX_PLAYERS) {
      socket.emit("server:full", {
        count: players.size,
        capacity: MAX_PLAYERS
      });

      socket.emit("server-full", {
        count: players.size,
        capacity: MAX_PLAYERS
      });
      return;
    }

    const player = {
      id: socket.id,
      name: String(data.name || "بازیکن").slice(0, 20),
      x: 0,
      y: 0,
      z: 0,
      rot: 0,
      moving: false,
      running: false,
      animation: "idle",
      seq: 0
    };

    player.clientKey = clientKey;

    players.set(socket.id, player);

    if (clientKey) sessions.set(clientKey, socket.id);

    socket.data.joined = true;
    socket.join(ROOM);

    const list = getPlayers();

    socket.emit("players:init", list);

    socket.emit("joined-server", {
      id: socket.id,
      room: ROOM,
      count: players.size,
      capacity: MAX_PLAYERS,
      players: list
    });

    socket.to(ROOM).emit("player:joined", player);
    socket.to(ROOM).emit("player-joined", player);

    sendCounts();
  }

  socket.on("join-server", joinGame);
  socket.on("player:join", joinGame);

  function movePlayer(data = {}) {
    if (!socket.data.joined) return;

    const player = players.get(socket.id);
    if (!player || typeof data !== "object") return;

    const now = Date.now();

    if (now - socket.data.lastMove < 40) return;
    socket.data.lastMove = now;

    const rot = data.rot ?? data.rotation ?? 0;

    if (
      !Number.isFinite(data.x) ||
      !Number.isFinite(data.y) ||
      !Number.isFinite(data.z) ||
      !Number.isFinite(rot) ||
      Math.abs(data.x) > 10000 ||
      Math.abs(data.y) > 1000 ||
      Math.abs(data.z) > 10000
    ) return;

    if (
      Number.isSafeInteger(data.seq) &&
      data.seq <= player.seq
    ) return;

    Object.assign(player, {
      x: data.x,
      y: data.y,
      z: data.z,
      rot,
      moving: data.moving === true,
      running: data.running === true,
      animation: String(data.animation || "idle").slice(0, 20),
      seq: Number.isSafeInteger(data.seq)
        ? data.seq
        : player.seq + 1,
      updatedAt: now
    });

    socket.to(ROOM).emit("player:moved", player);
    socket.to(ROOM).emit("player-moved", player);
  }

  socket.on("player:move", movePlayer);
  socket.on("move", movePlayer);

  socket.on("get-players", () => {
    if (socket.data.joined) {
      socket.emit("players:init", getPlayers());
      socket.emit("players-list", getPlayers());
    }
  });

  socket.on("leave-server", () => {
    removePlayer(socket, "left");
  });

  socket.on("disconnect", reason => {
    removePlayer(socket, reason);
  });

  socket.on("error", error => {
    console.error("Socket error:", error.message);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("JEET SHAHR ONLINE 3D");
  console.log("PORT:", PORT);
  console.log("ROOM:", ROOM);
  console.log("MAX PLAYERS:", MAX_PLAYERS);
});
