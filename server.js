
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

app.use(express.json());

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  },
  transports: ["websocket", "polling"],
  pingInterval: 25000,
  pingTimeout: 60000,
  connectTimeout: 20000
});

const players = new Map();

function publicPlayer(player) {
  return {
    id: player.id,
    name: player.name,
    x: player.x,
    y: player.y,
    z: player.z,
    rotation: player.rotation,
    rot: player.rotation,
    yaw: player.rotation,
    moving: player.moving,
    action: player.action,
    animation: player.animation,
    jumping: player.jumping,
    skin: player.skin
  };
}

function getPlayers() {
  return Array.from(players.values()).map(publicPlayer);
}

function sendPlayerCount() {
  io.to(ROOM).emit("players:count", {
    players: players.size,
    capacity: MAX_PLAYERS
  });
}

app.get("/", (req, res) => {
  res.json({
    status: "online",
    name: "JeetShahr Online 3D",
    server: SERVER_ID,
    room: ROOM,
    players: players.size,
    capacity: MAX_PLAYERS
  });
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

io.on("connection", (socket) => {
  console.log("Connected:", socket.id);

  socket.on("join-server", (data = {}) => {
    if (socket.data.joined) return;

    if (players.size >= MAX_PLAYERS) {
      socket.emit("server:full", {
        message: "ظرفیت سرور تکمیل است."
      });
      return;
    }

    const player = {
      id: socket.id,
      name: String(data.name || "بازیکن").slice(0, 18),
      x: 0,
      y: 0,
      z: 0,
      rotation: 0,
      moving: false,
      action: "idle",
      animation: "idle",
      jumping: false,
      skin: data.skin || "default",
      lastMove: 0
    };

    socket.data.joined = true;
    socket.join(ROOM);
    players.set(socket.id, player);

    socket.emit("joined-server", {
      id: socket.id,
      selfId: socket.id,
      server: SERVER_ID,
      room: ROOM,
      players: getPlayers(),
      capacity: MAX_PLAYERS
    });

    socket.emit("players:init", {
      players: getPlayers()
    });

    socket.to(ROOM).emit("player:joined", publicPlayer(player));
    socket.to(ROOM).emit("player-joined", publicPlayer(player));

    sendPlayerCount();

    console.log("Player joined:", player.name, socket.id);
  });

  socket.on("player:join", (data) => {
    socket.emit("join-server", data || {});
  });

  socket.on("player:move", (data = {}) => {
    const player = players.get(socket.id);
    if (!player || !socket.data.joined) return;

    const now = Date.now();
    if (now - player.lastMove < 25) return;
    player.lastMove = now;

    const number = (value, fallback) => {
      const n = Number(value);
      return Number.isFinite(n) ? Math.max(-10000, Math.min(10000, n)) : fallback;
    };

    player.x = number(data.x, player.x);
    player.y = number(data.y, player.y);
    player.z = number(data.z, player.z);
    player.rotation = number(
      data.rotation ?? data.rot ?? data.yaw,
      player.rotation
    );

    player.moving = Boolean(data.moving);
    player.action = String(data.action || "idle").slice(0, 30);
    player.animation = String(data.animation || player.action).slice(0, 30);
    player.jumping = Boolean(data.jumping);

    if (data.skin !== undefined) {
      player.skin = String(data.skin).slice(0, 50);
    }

    const update = publicPlayer(player);

    socket.to(ROOM).emit("player:moved", update);
    socket.to(ROOM).emit("player-moved", update);
  });

  socket.on("move", (data) => {
    socket.emit("player:move", data || {});
  });

  function leave() {
    if (!socket.data.joined) return;

    const player = players.get(socket.id);
    players.delete(socket.id);
    socket.data.joined = false;
    socket.leave(ROOM);

    if (player) {
      io.to(ROOM).emit("player:left", { id: socket.id });
      io.to(ROOM).emit("player-left", { id: socket.id });
      console.log("Player left:", player.name, socket.id);
    }

    sendPlayerCount();
  }

  socket.on("leave-server", leave);
  socket.on("disconnect", leave);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("JeetShahr 3D server started");
  console.log("Port:", PORT);
  console.log("Room:", ROOM);
  console.log("Capacity:", MAX_PLAYERS);
});
