const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const url = process.env.BASE_URL || "http://127.0.0.1:3197";
(async () => {
  const child = process.env.BASE_URL
    ? null
    : require("node:child_process").fork("./server.js", [], {
        env: { ...process.env, PORT: 3197 },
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
    for (let i = 0; i < 5; i++) {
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
        localStorage.setItem(
          "cards.nick.0",
          ["Алиса", "Борис", "Даша", "Миша", "Лена"][i],
        );
        localStorage.setItem("cards.fx", i ? "off" : "balanced");
        if (!localStorage.getItem("cards.sleeve"))
          localStorage.setItem(
            "cards.sleeve",
            ["ice", "orbit", "aurora", "eclipse", "fire"][i],
          );
      }, i);
      await p.goto(url);
      await p.evaluate(() => openNet());
      if (!i) {
        await p.locator("#party-size").selectOption("5");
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

    async function verify(ids) {
      for (const p of pages)
        await p.waitForFunction(
          (ids) =>
            ids.every((id, i) => {
              const cards = [
                ...document.querySelectorAll('[data-owner="' + i + '"]'),
              ];
              return (
                cards.length >= 3 &&
                cards.every((el) => el.querySelector("svg." + id))
              );
            }),
          ids,
        );
    }
    const ids = ["ice", "orbit", "aurora", "eclipse", "fire"];
    await verify(ids);
    console.log("5 seats synced");
    await a.evaluate(() => {
      G.sel = [0];
      render();
      setThemeMode("dark");
      openFX();
    });
    await a.locator("[data-sleeve=fire]").tap();
    ids[0] = "fire";
    await verify(ids);
    assert(await a.evaluate(() => net.rev === 1 && G.sel[0] === 0));
    if (process.env.SHOTS) await a.screenshot({ path: "../settings18.png" });
    await a.evaluate(() => closeFX());
    if (process.env.SHOTS) await a.screenshot({ path: "../game18.png" });
    await a.reload();
    await a.waitForFunction(() => net.active);
    await verify(ids);
    await b.evaluate(() => {
      setFX("off");
      openFX();
    });
    assert(
      await b.evaluate(
        () => document.querySelector(".sleeve g").getAnimations().length === 0,
      ),
    );
    await b.locator("[data-sleeve=ice]").tap();
    ids[1] = "ice";
    await verify(ids);
    await a.evaluate(() => submitNetAction(chooseBotAction(net.player)));
    for (const p of pages) await p.waitForFunction(() => net.rev === 2);
    await verify(ids);
    assert.deepEqual(errors, []);
    console.log("live change, reload, disabled effects and move OK");
  } finally {
    await browser?.close();
    child?.kill();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
