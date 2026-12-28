const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const { WebSocketServer } = require("ws");
const { engine } = require("./rules");
const html = fs.readFileSync(path.join(__dirname, "public/index.html"));
const rooms = new Map();
const words =
  "МАРС ЛУНА ВЕГА ЗОРЯ ЛЕС МОРЕ РЕКА ГРОМ ДУБ ЯНТАРЬ ЛИС ВОЛК СОКОЛ ОРЕЛ КИТ РЫСЬ ЗВЕЗДА КОМЕТА ТУЧА ВЕТЕР СНЕГ ДОЖДЬ ОГОНЬ ГОРА ОСТРОВ ПЛЯЖ МОСТ БАШНЯ ЗАМОК КЛАД ТЕНЬ ЭХО РАССВЕТ ЗАКАТ НЕБО ПЕСОК ЧАЙ ЯБЛОКО ЛИМОН МЯТА ПЕРЕЦ КЕДР ИВА СОСНА ТРАВА ЦВЕТОК ЖУК ПЧЕЛА ЯКОРЬ ПАРУС КОМПАС ШТОРМ РИФ ЗАЛИВ ДЮНА ОАЗИС ТУНДРА ВУЛКАН".split(
    " ",
  );
const norm = (s) =>
    String(s || "")
      .trim()
      .toUpperCase()
      .replace(/Ё/g, "Е")
      .replace(/\s+/g, " "),
  name = (s) =>
    String(s || "")
      .replace(/[<>\x00-\x1f]/g, "")
      .trim()
      .slice(0, 30),
  token = () => crypto.randomBytes(24).toString("hex");
const zlib = require("node:zlib");
const files = new Map(
  [
    ["/", html],
    ...["/sw.js", "/three.js"].map((u) => [
      u,
      fs.readFileSync(path.join(__dirname, "public", u)),
    ]),
  ].map(([u, data]) => [u, { data, gzip: zlib.gzipSync(data) }]),
);
const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
  }
  const url = req.url.split("?")[0];
  if (
    /^\/assets\/(victory\.wav|citron\.svg|citron-(32|180|192|512)\.png|manifest\.webmanifest)$/.test(
      url,
    )
  ) {
    const file = path.join(__dirname, "public", url);
    res.writeHead(200, {
      "Content-Type": url.endsWith(".wav")
        ? "audio/wav"
        : url.endsWith(".png")
          ? "image/png"
          : url.endsWith(".svg")
            ? "image/svg+xml"
            : "application/manifest+json",
    });
    return res.end(fs.readFileSync(file));
  }
  if (!files.has(url)) {
    res.writeHead(404);
    return res.end();
  }
  const gzip = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  res.writeHead(200, {
    "Content-Type":
      url === "/" ? "text/html; charset=utf-8" : "application/javascript",
    "Cache-Control": "no-cache",
    Vary: "Accept-Encoding",
    ...(gzip ? { "Content-Encoding": "gzip" } : {}),
  });
  res.end(files.get(url)[gzip ? "gzip" : "data"]);
});
const wss = new WebSocketServer({
  server,
  path: "/ws",
  maxPayload: 4096,
  verifyClient: ({ req }) => {
    try {
      return (
        !req.headers.origin ||
        new URL(req.headers.origin).host === req.headers.host
      );
    } catch {
      return false;
    }
  },
});
const send = (ws, m) => {
  if (ws?.bufferedAmount > 262144) return ws.terminate();
  if (ws?.readyState === 1) ws.send(JSON.stringify(m));
};
const err = (ws, message) => send(ws, { type: "error", message });
const sleeveIds = [
  "fire",
  "ice",
  "orbit",
  "aurora",
  "eclipse",
  "comet",
  "moon",
  "rocket",
  "galaxy",
  "ufo",
  "lotus",
  "wings",
  "leaf",
  "bloom",
  "peaks",
  "gem",
  "bolt",
  "crown",
  "eye",
  "compass",
  "wave",
  "jelly",
  "pearl",
  "koi",
  "anchor",
];
const sleeves = (r) => r.seats.map((p, i) => p?.sleeve || sleeveIds[i]);
function state(r, i, event = { kind: "sync" }, message) {
  const g = r.game;
  send(r.seats[i]?.ws, {
    type: "state",
    sleeves: sleeves(r),
    ack: r.seats[i].ack,
    rev: r.rev,
    state: g.view(i),
    deadline: g.state.deadline,
    won: g.won,
    event,
    message,
    offline: r.seats.flatMap((p, j) =>
      p && p.ws?.readyState !== 1 ? [j] : [],
    ),
  });
}
function broadcast(r, event) {
  r.seats.forEach((p, i) => {
    if (p) state(r, i, event);
  });
}
function lobby(r) {
  const seats = r.seats.flatMap((p, i) => (p ? [i] : []));
  const names = seats.map((i) => ({
    i,
    name: r.seats[i].name || "Игрок " + (i + 1),
  }));
  r.seats.forEach((p) => send(p?.ws, { type: "lobby", seats, names }));
  if (seats.length === r.humans && !r.game) {
    r.game = engine(
      r.capacity,
      r.humans,
      r.seats.map((p) => p?.name),
    );
    r.rev++;
    broadcast(r, { kind: "start" });
    schedule(r);
  }
}
const botReplies = {
  readyQ: ["readyYes", "inGame"],
  howQ: ["fine", "great"],
  cardsQ: ["secret", "mystery"],
  againQ: ["againYes", "whyNot"],
  hello: ["hello", "welcome", "luck"],
  welcome: ["thanks", "hello", "luck"],
  luck: ["thanks", "mutualLuck", "ready"],
  super: ["thanks", "nice", "agree"],
  oops: ["happens", "noWorries", "nextTime"],
  nice: ["thanks", "lucky", "agree"],
  thanks: ["noWorries", "welcomeBack"],
  bye: ["bye", "seeYou"],
};
function botSpeech(r, choices, reply = false) {
  if (
    !r.game ||
    r.game.won !== null ||
    !choices?.length ||
    r.humans === r.capacity
  )
    return;
  if (!reply && (r.chatTimer || Date.now() - (r.lastChat || 0) < 6500)) return;
  if (reply && r.chatTimer && r.replyPending) return;
  const game = r.game,
    state = game.state;
  const bots = state.players.flatMap((p, i) =>
    p.bot && !state.finished?.includes(i) ? [i] : [],
  );
  if (!bots.length) return;
  const actor = bots.includes(state.turn)
    ? state.turn
    : (bots.find((i) => i !== r.lastSpeaker) ?? bots[0]);
  clearTimeout(r.chatTimer);
  r.replyPending = reply;
  const delay = Math.max(
    850 + Math.random() * 600,
    (r.lastChat || 0) + 2400 - Date.now(),
  );
  r.chatTimer = setTimeout(() => {
    r.chatTimer = null;
    r.replyPending = false;
    if (
      !rooms.has(r.id) ||
      r.game !== game ||
      game.won !== null ||
      game.state.finished?.includes(actor)
    )
      return;
    const pool = choices.filter((id) => id !== r.lastLine);
    const id = pool[Math.floor(Math.random() * pool.length)] || choices[0];
    r.lastLine = id;
    r.lastSpeaker = actor;
    r.lastChat = Date.now();
    for (const p of r.seats) send(p?.ws, { type: "emote", actor, id });
  }, delay);
}
function schedule(r) {
  clearTimeout(r.timer);
  if (!r.game || r.game.won !== null) return;
  const g = r.game.state,
    rev = r.rev,
    actor = g.turn,
    bot = g.players[actor].bot;
  r.timer = setTimeout(
    () => {
      if (r.rev !== rev || !rooms.has(r.id)) return;
      apply(
        r,
        actor,
        bot ? r.game.chooseBotAction(actor) : { kind: "timeout" },
        rev,
        true,
      );
    },
    bot ? 900 + Math.random() * 600 : Math.max(1, g.deadline - Date.now()),
  );
}
function apply(r, i, a, rev, internal = false) {
  if (!r.game) return;
  if (rev !== r.rev || r.game.state.turn !== i || r.game.won !== null) {
    if (!internal) state(r, i, { kind: "sync" }, "Ход уже изменился");
    return;
  }
  if (!internal && a?.kind === "timeout")
    return state(r, i, { kind: "sync" }, "Недопустимый ход");
  if (Date.now() >= r.game.state.deadline) a = { kind: "timeout" };
  const result = r.game.move(i, a);
  if (!result.ok) {
    if (!internal) state(r, i, { kind: "sync" }, result.message);
    return;
  }
  r.rev++;
  broadcast(r, result.event);
  const event = result.event;
  if (i < r.humans) {
    if (event.place) botSpeech(r, ["congrats", "wellPlayed"]);
    else if (event.cards?.length === 4 && event.burn)
      botSpeech(r, ["chmyrWow", "impressive"]);
    else if (event.burn || event.cards?.length === 3)
      botSpeech(r, ["nice", "wellPlayed", "impressive"]);
  } else if (event.burn) botSpeech(r, ["super", "agree"]);

  schedule(r);
}
function attach(ws, r, i) {
  const p = r.seats[i];
  if (p.ws && p.ws !== ws) p.ws.close(4001, "Replaced");
  p.ws = ws;
  ws.room = r;
  ws.slot = i;
  r.touched = Date.now();
  send(ws, {
    type: "session",
    room: r.id,
    token: p.token,
    slot: i,
    capacity: r.capacity,
    humans: r.humans,
  });
  if (r.game) {
    if (r.pausedAt != null) {
      r.game.state.deadline += Date.now() - r.pausedAt;
      delete r.pausedAt;
    }
    broadcast(r, { kind: "sync" });
    schedule(r);
  } else lobby(r);
}
wss.on("connection", (ws) => {
  let credit = 40,
    last = Date.now();
  ws.alive = true;
  ws.on("pong", () => (ws.alive = true));
  ws.on("error", (e) => console.warn("socket", e.code));
  ws.on("message", (raw) => {
    try {
      const now = Date.now();
      credit = Math.min(40, credit + (now - last) / 50);
      last = now;
      if (--credit < 0) return ws.close(1008, "Rate limit");
      const m = JSON.parse(raw);
      if (
        !m ||
        typeof m !== "object" ||
        Array.isArray(m) ||
        [m.name, m.room, m.token].some(
          (x) => x !== undefined && typeof x !== "string",
        )
      )
        return;
      if (ws.readyState !== 1) return;
      if (!ws.room) {
        if (m.type === "create") {
          const capacity = Number(m.capacity),
            humans = Number(m.humans);
          if (
            !Number.isInteger(capacity) ||
            capacity < 2 ||
            capacity > 5 ||
            !Number.isInteger(humans) ||
            humans < 2 ||
            humans > capacity
          )
            return err(ws, "Неверное количество игроков");
          if (rooms.size >= 500) return err(ws, "Сервер занят");
          let id;
          do {
            id =
              words[crypto.randomInt(words.length)] +
              " " +
              words[crypto.randomInt(words.length)];
          } while (rooms.has(id));
          const r = {
            id,
            capacity,
            humans,
            seats: Array(humans).fill(null),
            rev: 0,
            touched: Date.now(),
          };
          r.seats[0] = {
            token: token(),
            name: name(m.name),
            sleeve: sleeveIds.includes(m.sleeve) ? m.sleeve : null,
          };
          rooms.set(id, r);
          attach(ws, r, 0);
        } else if (m.type === "join") {
          const r = rooms.get(norm(m.room));
          if (!r || r.game)
            return err(ws, "Комната не найдена или игра началась");
          const i = r.seats.indexOf(null);
          if (i < 0) return err(ws, "Комната заполнена");
          r.seats[i] = {
            token: token(),
            name: name(m.name),
            sleeve: sleeveIds.includes(m.sleeve) ? m.sleeve : null,
          };
          attach(ws, r, i);
        } else if (m.type === "resume") {
          const r = rooms.get(norm(m.room)),
            i = r?.seats.findIndex((p) => p && p.token === m.token) ?? -1;
          if (i < 0) return err(ws, "Сессия истекла");
          if (sleeveIds.includes(m.sleeve)) r.seats[i].sleeve = m.sleeve;
          attach(ws, r, i);
        }
        return;
      }
      const r = ws.room,
        i = ws.slot;
      if (r.seats[i]?.ws !== ws) return;
      r.touched = Date.now();
      if (m.type === "sleeve") {
        if (!sleeveIds.includes(m.sleeve) || r.seats[i].sleeve === m.sleeve)
          return;
        r.seats[i].sleeve = m.sleeve;
        const update = { type: "sleeves", sleeves: sleeves(r) };
        for (const p of r.seats) send(p?.ws, update);
        return;
      }
      if (m.type === "ping") return send(ws, { type: "pong", rev: r.rev });
      if (m.type === "action") {
        if (!r.game) return err(ws, "Игра не началась");
        const p = r.seats[i];
        p.ids ??= new Set();
        if (
          typeof m.id !== "string" ||
          !/^[a-zA-Z0-9_-]{1,64}$/.test(m.id) ||
          p.ids.has(m.id) ||
          m.rev !== r.rev
        )
          return state(r, i);
        p.ids.add(m.id);
        if (p.ids.size > 256) p.ids.delete(p.ids.values().next().value);
        p.ack = m.id;
        apply(r, i, m.action, m.rev);
      } else if (m.type === "sync") {
        if (r.game) state(r, i);
        else lobby(r);
      } else if (
        m.type === "restart" &&
        i === 0 &&
        m.rev === r.rev &&
        r.game?.won !== null &&
        r.game
      ) {
        clearTimeout(r.chatTimer);
        r.chatTimer = null;
        r.lastChat = 0;
        r.game.reset();
        r.seats.forEach((seat, j) => {
          r.game.state.players[j].name = seat.name || "Игрок " + (j + 1);
        });
        r.rev++;
        broadcast(r, { kind: "start" });
        schedule(r);
      } else if (m.type === "profile") {
        r.seats[i].name = name(m.name);
        if (r.game) {
          r.game.state.players[i].name = r.seats[i].name || "Игрок " + (i + 1);
          broadcast(r, { kind: "sync" });
        }
      } else if (
        m.type === "emote" &&
        typeof m.id === "string" &&
        Object.hasOwn(botReplies, m.id)
      ) {
        if (Date.now() - (ws.lastEmote || 0) > 650) {
          ws.lastEmote = Date.now();
          botSpeech(r, botReplies[m.id], true);
          r.seats.forEach((p) =>
            send(p?.ws, { type: "emote", id: m.id, actor: i }),
          );
        }
      } else if (m.type === "leave") {
        if (!r.game) {
          r.seats[i] = null;
          lobby(r);
        }
        ws.close();
      }
    } catch (e) {
      console.error("message", e.message);
      err(ws, "Ошибка обработки запроса");
    }
  });
  ws.on("close", () => {
    const r = ws.room;
    if (r?.seats[ws.slot]?.ws === ws) {
      r.seats[ws.slot].ws = null;
      r.touched = Date.now();
      if (!r.seats.some((p) => p?.ws?.readyState === 1)) {
        clearTimeout(r.timer);
        if (r.game && r.game.won === null) r.pausedAt ??= Date.now();
      }
      if (r.game) broadcast(r, { kind: "sync" });
      else lobby(r);
    }
  });
});
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) {
      ws.terminate();
      continue;
    }
    ws.alive = false;
    ws.ping();
  }
  for (const [id, r] of rooms)
    if (
      Date.now() - r.touched > 3600000 &&
      !r.seats.some((p) => p?.ws?.readyState === 1)
    ) {
      clearTimeout(r.timer);
      rooms.delete(id);
    }
}, 15000).unref();
server.on("error", (e) => {
  console.error("HTTP", e.code);
  process.exitCode = 1;
});
process.once("SIGTERM", () => {
  clearInterval(heartbeat);
  for (const r of rooms.values()) clearTimeout(r.timer);
  for (const ws of wss.clients) ws.close(1012, "Restart");
  server.close();
  setTimeout(() => process.exit(0), 5000).unref();
});
server.listen(Number(process.env.PORT) || 3000, "0.0.0.0", () =>
  console.log("Citron listening", server.address().port),
);
