
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { randomUUID } = require("crypto");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  },
  transports: ["websocket", "polling"],
  pingInterval: 25000,
  pingTimeout: 10000
});

const PORT = process.env.PORT || 3000;
const ROOM = "room1";
const MAX_PLAYERS = 20;

const players = new Map();

app.get("/", (req, res) => {
  res.json({
    status: "online",
    server: "3D Multiplayer Server",
    room: ROOM,
    players: players.size,
    capacity: MAX_PLAYERS
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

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
    animation: "idle"
  };

  socket.data.playerId = player.id;
  socket.join(ROOM);

  players.set(socket.id, player);

  // Send existing players to the new player
  socket.emit("players:init", {
    selfId: player.id,
    players: Array.from(players.values())
      .filter(p => p.id !== player.id)
  });

  // Announce the new player
  socket.to(ROOM).emit("player:joined", player);

  console.log("Player joined:", player.id);

  // Receive live movement
  socket.on("player:move", (data) => {
    if (!players.has(socket.id)) return;
    if (!data || typeof data !== "object") return;

    const current = players.get(socket.id);

    const number = (value, fallback) => {
      const n = Number(value);
      return Number.isFinite(n)
        ? Math.max(-10000, Math.min(10000, n))
        : fallback;
    };

    current.x = number(data.x, current.x);
    current.y = number(data.y, current.y);
    current.z = number(data.z, current.z);
    current.rotation = number(data.rotation, current.rotation);

    if (typeof data.animation === "string") {
      current.animation = data.animation.slice(0, 20);
    }

    if (typeof data.skin === "string") {
      current.skin = data.skin.slice(0, 40);
    }

    socket.to(ROOM).emit("player:moved", current);
  });

  // Disconnect
  socket.on("disconnect", () => {
    const disconnected = players.get(socket.id);

    if (disconnected) {
      players.delete(socket.id);

      io.to(ROOM).emit("player:left", {
        id: disconnected.id
      });

      console.log("Player left:", disconnected.id);
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("3D Multiplayer Server Started");
  console.log("Port:", PORT);
});
