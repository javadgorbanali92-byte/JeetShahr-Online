
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 3000;
const ROOM = "room1";
const CAPACITY = 3;

app.use(express.json({ limit: "30kb" }));

const io = new Server(server, {
  cors: { origin: "*" },
  transports: ["polling", "websocket"],
  pingInterval: 25000,
  pingTimeout: 20000
});

const players = new Map();

function publicPlayer(p) {
  return {
    id: p.id,
    name: p.name,
    skin: p.skin,
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: p.yaw,
    action: p.action
  };
}

function roomPlayers() {
  return [...players.values()].map(publicPlayer);
}

function sendRoomState() {
  const list = roomPlayers();
  io.to(ROOM).emit("players", {
    players: list,
    count: list.length,
    capacity: CAPACITY
  });
  io.to(ROOM).emit("count", {
    count: list.length,
    capacity: CAPACITY
  });
}

function joinPlayer(socket, payload = {}, ack) {
  const reply = typeof ack === "function" ? ack : () => {};

  if (players.has(socket.id)) {
    const current = players.get(socket.id);
    const result = {
      ok: true,
      success: true,
      id: socket.id,
      players: roomPlayers(),
      count: players.size,
      capacity: CAPACITY
    };
    socket.emit("joined-server", result);
    reply(result);
    return;
  }

  if (players.size >= CAPACITY) {
    const error = {
      ok: false,
      error: "ظرفیت اتاق تکمیل است. حداکثر ۳ بازیکن می‌توانند وارد شوند."
    };
    socket.emit("server-full", error);
    reply(error);
    return;
  }

  const player = {
    id: socket.id,
    name: String(payload.name || "بازیکن").slice(0, 18),
    skin: String(payload.skin || "red").slice(0, 30),
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    action: "idle"
  };

  players.set(socket.id, player);
  socket.join(ROOM);

  const result = {
    ok: true,
    success: true,
    id: socket.id,
    selfId: socket.id,
    room: ROOM,
    server: "1",
    players: roomPlayers(),
    count: players.size,
    capacity: CAPACITY
  };

  // پاسخ مورد انتظار کلاینت بازی
  socket.emit("joined-server", result);
  reply(result);

  // اطلاع به بقیه بازیکنان
  socket.to(ROOM).emit("player-joined", publicPlayer(player));

  sendRoomState();

  console.log("Player joined:", player.name, socket.id);
}

function movePlayer(socket, data = {}) {
  const player = players.get(socket.id);
  if (!player) return;

  const number = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(-100, Math.min(100, n)) : fallback;
  };

  player.x = number(data.x, player.x);
  player.y = number(data.y, player.y);
  player.z = number(data.z, player.z);
  player.yaw = number(data.yaw ?? data.rot ?? data.rotation, player.yaw);
  player.action = String(data.action || "idle").slice(0, 20);

  if (data.skin) {
    player.skin = String(data.skin).slice(0, 30);
  }

  socket.to(ROOM).emit("player-moved", publicPlayer(player));
}

io.on("connection", (socket) => {
  console.log("Connected:", socket.id);

  socket.on("join-server", (payload, ack) => {
    joinPlayer(socket, payload, ack);
  });

  // نام‌های جایگزین برای سازگاری
  socket.on("player:join", (payload, ack) => {
    joinPlayer(socket, payload, ack);
  });

  socket.on("move", (data) => movePlayer(socket, data));
  socket.on("player:move", (data) => movePlayer(socket, data));

  socket.on("skin-change", (data = {}) => {
    const player = players.get(socket.id);
    if (!player) return;

    player.skin = String(data.skin || player.skin).slice(0, 30);
    socket.to(ROOM).emit("player-moved", publicPlayer(player));
  });

  socket.on("disconnect", () => {
    const existed = players.delete(socket.id);

    if (existed) {
      io.to(ROOM).emit("player-left", { id: socket.id });
      sendRoomState();
      console.log("Player left:", socket.id);
    }
  });
});

app.get("/", (req, res) => {
  res.send("JeetShahr Online 3D Server is running.");
});

app.get("/health", (req, res) => {
  res.json({
    status: "online",
    server: "1",
    room: ROOM,
    players: players.size,
    capacity: CAPACITY,
    playerList: roomPlayers()
  });
});

app.get("/api/support/health", (req, res) => {
  res.json({
    status: "online",
    aiConfigured: Boolean(process.env.AI_API_KEY),
    model: process.env.AI_MODEL || "gpt-4o-mini"
  });
});

// پشتیبانی هوش مصنوعی واقعی
app.post("/api/support/chat", async (req, res) => {
  const key = process.env.AI_API_KEY;

  if (!key) {
    return res.status(503).json({
      error: "کلید هوش مصنوعی روی سرور تنظیم نشده است."
    });
  }

  const message = String(req.body.message || "").slice(0, 4000);
  if (!message.trim()) {
    return res.status(400).json({ error: "پیام خالی است." });
  }

  const history = Array.isArray(req.body.history)
    ? req.body.history.slice(-10).map(item => ({
        role: item.role === "assistant" ? "assistant" : "user",
        content: String(item.content || "").slice(0, 2000)
      }))
    : [];

  try {
    const base = (process.env.AI_BASE_URL ||
      "https://api.openai.com/v1").replace(/\/+$/, "");

    const response = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.AI_MODEL || "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content:
              "تو دستیار پشتیبانی بازی جیت‌شهر آنلاین سه‌بعدی هستی. " +
              "به فارسی روان، دقیق و دوستانه پاسخ بده. " +
              "در مشکلات اتصال، ورود به اتاق، حرکت، دوربین و تنظیمات " +
              "مرحله‌به‌مرحله راهنمایی کن. اطلاعات ساختگی درباره وضعیت سرور نده."
          },
          ...history.filter(x => x.content !== message),
          { role: "user", content: message }
        ],
        temperature: 0.5,
        max_tokens: 700
      })
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("AI API error:", data);
      return res.status(502).json({
        error: data.error?.message || "سرویس هوش مصنوعی پاسخ نداد."
      });
    }

    const reply = data.choices?.[0]?.message?.content;
    if (!reply) throw new Error("پاسخ خالی از AI");

    res.json({ reply });
  } catch (error) {
    console.error("AI error:", error);
    res.status(502).json({
      error: "ارتباط با هوش مصنوعی ناموفق بود."
    });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`JeetShahr server running on port ${PORT}`);
});
