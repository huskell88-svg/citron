const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const url = process.env.BASE_URL || "http://127.0.0.1:3196";
(async () => {
  const child = process.env.BASE_URL
    ? null
    : require("node:child_process").fork("./server.js", [], {
        env: { ...process.env, PORT: 3196 },
      });
  let browser;
  try {
    if (child) {
      for (let i = 0; i < 100; i++) {
        if (
          await fetch(url + "/health")
            .then((r) => r.ok)
            .catch(() => false)
        )
          break;
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    browser = await chromium.launch({
      channel: process.env.CHANNEL || "msedge",
    });
    const errors = [],
      pages = [];
    for (let i = 0; i < 2; i++) {
      const p = await browser.newPage({
        viewport: { width: 393, height: 852 },
        isMobile: true,
        hasTouch: true,
      });
      pages.push(p);
      p.setDefaultTimeout(9000);
      p.on("pageerror", (err) => {
        errors.push(err.message);
        console.error(err.message);
      });
      await p.addInitScript((i) => {
        Object.defineProperty(navigator, "standalone", { value: true });
        localStorage.setItem("cards.nick.0", ["Алиса", "Борис", "Даша"][i]);
        localStorage.setItem("cards.fx", "balanced");
      }, i);
      await p.goto(url);
      await p.evaluate(() => openNet());
      if (!i) {
        await p.locator("#party-size").selectOption("2");
        await p.evaluate(() => setBotsEnabled(false));
        await p.locator("#lan-create").click();
        await p.waitForFunction(() => wsSession);
      } else {
        await p
          .locator("#room-name")
          .fill(await pages[0].evaluate(() => wsSession.room));
        await p.locator("#lan-join").click();
      }
    }
    for (const p of pages) await p.waitForFunction(() => net.active);
    const [a, b] = pages;
    const ready = (p, rev) =>
      p.waitForFunction(
        (r) =>
          net.rev === r &&
          !net.linkDown &&
          !net.awaiting &&
          !busy &&
          $("rejoin").hidden,
        rev,
        { timeout: 16000, polling: 50 },
      );
    const before = await a.evaluate(() => G.deadline - Date.now());
    await Promise.all(
      pages.map((p) =>
        p.evaluate(() => {
          ws.onclose = null;
          ws.close();
        }),
      ),
    );
    await a.waitForTimeout(1700);
    await Promise.all(pages.map((p) => p.evaluate(() => retrySession())));
    await Promise.all(pages.map((p) => ready(p, 1)));
    assert(
      await a.evaluate(
        (remaining) => G.deadline - Date.now() > remaining - 1000,
        before,
      ),
    );
    console.log("empty table clock paused");
    const play = (p) =>
      p.evaluate(() => {
        if (!canAct()) throw Error("locked");
        submitNetAction(chooseBotAction(net.player));
      });
    const drop = (p) =>
      p.evaluate(() => {
        window.previous = ws;
        ws.send = () => {};
      });
    await drop(a);
    await play(a);
    await a.locator("#rejoin").waitFor();
    if (process.env.SHOTS) await a.screenshot({ path: "../rejoin.png" });
    await a.locator("#rejoin").click();
    await Promise.all(pages.map((p) => ready(p, 2)));
    assert(await a.evaluate(() => ws !== previous && !wsPending));
    console.log("manual retry delivers unsent move");
    const sender = pages[await a.evaluate(() => G.turn)];
    await sender.evaluate(() => {
      window.previous = ws;
      ws.onmessage = () => {};
    });
    await play(sender);
    await Promise.all(pages.map((p) => ready(p, 3)));
    assert(await sender.evaluate(() => ws !== previous));
    console.log("lost ack, exactly one move");
    const actor = await a.evaluate(() => G.turn),
      other = pages[1 - actor];
    await other.evaluate(() => {
      const receive = ws.onmessage;
      ws.onmessage = (e) => {
        if (JSON.parse(e.data).type === "state") {
          ws.onmessage = receive;
          return;
        }
        receive(e);
      };
    });
    await play(pages[actor]);
    await ready(pages[actor], 4);
    await ready(other, 4);
    console.log("missed opponent move restored via heartbeat");
    await b.evaluate(() => {
      window.previous = ws;
    });
    await b.locator("#burger-toggle").click();
    await b.locator("#rejoin-menu").click();
    await ready(b, 4);
    assert(await b.evaluate(() => ws !== previous));
    console.log("menu retry");
    await a.evaluate(() => {
      G.deadline = Date.now() - 1;
    });
    await a.waitForFunction(() => G.deadline > Date.now());
    console.log("stale deadline recovered");
    const current = pages[await a.evaluate(() => G.turn)];
    await current.evaluate(() => {
      window.previous = ws;
      ws.send = () => {
        throw Error("connection interrupted");
      };
    });
    await play(current);
    await Promise.all(pages.map((p) => ready(p, 5)));
    assert(await current.evaluate(() => ws !== previous && !wsPending));
    console.log("send error recovered");
    const reloadPlayer = pages[await a.evaluate(() => G.turn)];
    const seat = await reloadPlayer.evaluate(() => net.player);
    await drop(reloadPlayer);
    await play(reloadPlayer);
    await reloadPlayer.reload();
    await Promise.all(pages.map((p) => ready(p, 6)));
    assert.equal(await reloadPlayer.evaluate(() => net.player), seat);
    assert(
      await reloadPlayer.evaluate(
        () => !sessionStorage.getItem(WS_KEY + ".move"),
      ),
    );
    console.log("pending move restored after reload");
    for (const p of pages)
      await p.evaluate(() => {
        window.previous = ws;
        window.wins = 0;
        window.sounds = 0;
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
          if (this.buffer?.duration === 2) window.sounds++;
          return start.apply(this, args);
        };
        new MutationObserver((rs) => {
          for (const r of rs)
            for (const e of r.addedNodes) if (e.id === "victory") window.wins++;
        }).observe(document.body, { childList: true });
      });
    for (let step = 0; step < 1100; step++) {
      const [rev, turn, won] = await a.evaluate(() => [
        net.rev,
        G.turn,
        net.won,
      ]);
      if (won !== null) {
        await pages[won].waitForFunction(
          () => window.wins === 1 && window.sounds === 1,
        );
        assert.equal(await pages[1 - won].evaluate(() => window.wins), 0);
        await pages[won].evaluate(() => wsResume());
        await pages[won].waitForTimeout(300);
        assert.equal(await pages[won].evaluate(() => window.wins), 1);
        console.log("winner only, single sound and fireworks", won, rev);
        break;
      }
      if (step === 30) {
        await drop(pages[turn]);
        await play(pages[turn]);
        await Promise.all(pages.map((p) => ready(p, rev + 1)));
        console.log("midgame automatic reconnect");
        continue;
      }
      await play(pages[turn]);
      await Promise.all(
        pages.map((p) =>
          p.waitForFunction((r) => net.rev === r, rev + 1, { polling: 45 }),
        ),
      );
    }
    assert.notEqual(await a.evaluate(() => net.won), null);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    child?.kill();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
