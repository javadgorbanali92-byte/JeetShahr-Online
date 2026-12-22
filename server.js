
"use strict";

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { randomUUID } = require("crypto");

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 3000;
const ROOM = "jeetshahr-room";
const MAX_PLAYERS = 5;

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  },
  transports: ["websocket", "polling"],
  pingInterval: 20000,
  pingTimeout: 10000
});

const players = new Map();

app.get("/", (req, res) => {
  res.json({
    status: "online",
    game: "JeetShahr Online 3D",
    room: ROOM,
    players: players.size,
    capacity: MAX_PLAYERS
  });
});

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    players: players.size,
    capacity: MAX_PLAYERS
  });
});

function safeNumber(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(-10000, Math.min(10000, n));
}

function publicPlayer(player) {
  return {
    id: player.id,
    x: player.x,
    y: player.y,
    z: player.z,
    rotation: player.rotation,
    skin: player.skin,
    animation: player.animation
  };
}

io.on("connection", (socket) => {
  if (players.size >= MAX_PLAYERS) {
    socket.emit("server:full");
    socket.disconnect(true);
    return;
  }

  const player = {
    id: randomUUID(),
    x: Math.random() * 8 - 4,
    y: 0,
    z: Math.random() * 8 - 4,
    rotation: 0,
    skin: "default",
    animation: "idle",
    lastMove: 0
  };

  socket.data.playerId = player.id;
  socket.join(ROOM);

  // Save player before sending initialization.
  players.set(socket.id, player);

  // Send all existing players to the new player.
  socket.emit("players:init", {
    selfId: player.id,
    players: Array.from(players.values())
      .filter(p => p.id !== player.id)
      .map(publicPlayer)
  });

  // Notify everyone else about the new player.
  socket.to(ROOM).emit("player:joined", publicPlayer(player));

  // Send current room information.
  io.to(ROOM).emit("server:stats", {
    players: players.size,
    capacity: MAX_PLAYERS
  });

  console.log("JOIN:", player.id, "Players:", players.size);

  socket.on("player:move", (data) => {
    const current = players.get(socket.id);
    if (!current || !data || typeof data !== "object") return;

    // Limit movement messages to approximately 30 per second.
    const now = Date.now();
    if (now - current.lastMove < 25) return;
    current.lastMove = now;

    current.x = safeNumber(data.x, current.x);
    current.y = safeNumber(data.y, current.y);
    current.z = safeNumber(data.z, current.z);
    current.rotation = safeNumber(
      data.rotation,
      current.rotation
    );

    if (typeof data.skin === "string") {
      current.skin = data.skin.slice(0, 40);
    }

    if (typeof data.animation === "string") {
      current.animation = data.animation.slice(0, 20);
    }

    // Send movement to every other player in this room.
    socket.to(ROOM).emit(
      "player:moved",
      publicPlayer(current)
    );
  });

  socket.on("disconnect", () => {
    const disconnected = players.get(socket.id);
    if (!disconnected) return;

    players.delete(socket.id);

    io.to(ROOM).emit("player:left", {
      id: disconnected.id
    });

    io.to(ROOM).emit("server:stats", {
      players: players.size,
      capacity: MAX_PLAYERS
    });

    console.log(
      "LEFT:",
      disconnected.id,
      "Players:",
      players.size
    );
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("================================");
  console.log("JEETSHAHR 3D SERVER ONLINE");
  console.log("PORT:", PORT);
  console.log("ROOM:", ROOM);
  console.log("MAX PLAYERS:", MAX_PLAYERS);
  console.log("================================");
});
