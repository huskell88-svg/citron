const WebSocket = require("ws"),
  assert = require("node:assert/strict"),
  { engine } = require("./rules"),
  delay = require("node:timers/promises").setTimeout;
let bytes = 0,
  count = 0;
async function match(n, h, k) {
  const players = [],
    ai = engine(n, h);
  function connect(request) {
    const ws = new WebSocket(
      (process.env.BASE_URL || "http://127.0.0.1:3192").replace(/^http/, "ws") +
        "/ws",
    );
    const p = { ws, send: (m) => ws.send(JSON.stringify(m)) };
    ws.on("open", () => p.send(request));
    ws.on("message", (raw) => {
      bytes += raw.length;
      const m = JSON.parse(raw);
      if (m.type === "error") throw Error(m.message);
      if (m.type === "session") p.session = m;
      if (m.type === "state") {
        const i = p.session.slot;
        assert(m.rev >= (p.m?.rev || 0));
        assert(m.state.deck.every((x) => x === null));
        m.state.players.forEach((v, j) => {
          assert(v.closed.every((x) => x === null));
          if (i !== j) assert(v.hand.every((x) => x === null));
        });
        p.m = m;
        count++;
      }
    });
    return p;
  }
  async function wait(fn) {
    for (let i = 0; i < 500; i++) {
      if (fn()) return;
      await delay(20);
    }
    throw Error("timeout " + players.map((p) => p.m?.rev));
  }
  try {
    players.push(connect({ type: "create", capacity: n, humans: h }));
    await wait(() => players[0].session);
    const room = players[0].session.room;
    for (let j = 1; j < h; j++) {
      players.push(connect({ type: "join", room }));
      await wait(() => players[j].session);
    }
    for (let rev = 1; rev <= 1000; rev++) {
      await wait(() => players.every((p) => p.m?.rev === rev));
      const m = players[0].m,
        i = m.state.turn;
      for (const p of players) {
        assert.equal(p.m.state.turn, i);
        assert.deepEqual(p.m.state.pile, m.state.pile);
        assert.equal(p.m.won, m.won);
      }
      if (m.won !== null) {
        console.log("finished", n, h, rev);
        return;
      }
      if (rev === 4) {
        const old = players[1];
        old.ws.terminate();
        players[1] = connect({ ...old.session, type: "resume" });
        await wait(() => players[1].m?.rev === rev);
      }
      if (i >= h) continue;
      const p = players[i];
      Object.assign(ai.state, p.m.state);
      const msg = {
        type: "action",
        rev,
        id: "a" + rev,
        action: ai.chooseBotAction(i),
      };
      if (rev === 1) {
        players[1].send(msg);
        p.send({
          ...msg,
          id: "invalid",
          action: { kind: "play", z: "hand", idxs: [0, 0] },
        });
        await wait(() => p.m.ack === "invalid");
        assert.equal(p.m.rev, 1);
      }
      if (k === 0 && rev === 3) await delay(1500);
      p.send(msg);
      if (rev === 1) p.send(msg);
      await delay(55);
    }
    throw Error("unfinished");
  } finally {
    players.forEach((p) => p.ws.close());
  }
}
async function suite() {
  const child = process.env.BASE_URL
    ? null
    : require("node:child_process").fork("./server.js", [], {
        env: { ...process.env, PORT: 3192 },
      });
  try {
    const health =
      (process.env.BASE_URL || "http://127.0.0.1:3192") + "/health";
    for (let i = 0; i < 100; i++) {
      if (
        await fetch(health)
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await delay(100);
    }
    assert((await (await fetch(health)).json()).ok);
    await Promise.all(
      Array.from({ length: 20 }, (_, k) => {
        let n = 2 + (k % 4);
        return match(n, k >= 17 ? n - 1 : n, k);
      }),
    ).then(() => console.log("20 games", bytes, count));
  } finally {
    child?.kill();
  }
}
suite().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
