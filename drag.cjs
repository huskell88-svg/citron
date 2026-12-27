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

    for (const mode of ["balanced", "off", "full"]) {
      await a.evaluate((mode) => {
        setFX(mode);
        setFocusEnabled(true);
      }, mode);
      await a.waitForTimeout(650);
      const c = a.locator("#hand .card:not(.offpage)").first(),
        r = await c.boundingBox();
      const x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      await a.mouse.move(x, y);
      await a.mouse.down();
      await a.mouse.move(x, y - 20);
      await a.waitForSelector("#drag-layer .card", { timeout: 1500 });
      for (const id of [
        "emote-btn",
        "deck-count",
        "pile-count",
        "burger-toggle",
        "turn-clock",
        "top",
      ]) {
        const t = await a.locator("#" + id).boundingBox();
        const tx = t.x + t.width / 2,
          ty = t.y + t.height / 2;
        await a.mouse.move(tx, ty + 45);
        await a.waitForTimeout(360);
        const ok = await a.evaluate(
          ([x, y]) => {
            const style = document.createElement("style");
            style.textContent =
              "body #drag-layer .card{pointer-events:auto!important}";
            document.head.append(style);
            const el = document.elementFromPoint(x, y);
            style.remove();
            return (
              !!el?.closest("#drag-layer") &&
              drag.els.length === drag.copies.length
            );
          },
          [tx, ty],
        );
        assert(ok, mode + " " + id);
      }
      await a.evaluate(() => window.dispatchEvent(new Event("blur")));
      await a.mouse.up();
      assert(
        await a.evaluate(
          () => !document.querySelector("#drag-layer,.drag-source,.lifted"),
        ),
      );
      console.log(mode, "above all targets, cleanup OK");
    }

    const card = a.locator("#hand .card.ok:not(.offpage)").first();
    const r = await card.boundingBox(),
      floor = await a.locator("#floor").boundingBox();
    await a.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await a.mouse.down();
    await a.mouse.move(r.x + r.width / 2, r.y - 30);
    await a.mouse.move(floor.x + floor.width / 2, floor.y + floor.height / 2);
    await a.waitForTimeout(300);
    await a.mouse.up();
    for (const p of pages)
      await p.waitForFunction(
        () =>
          net.rev === 2 &&
          !document.querySelector("#drag-layer,.drag-source,.lifted"),
      );
    assert.deepEqual(errors, []);
    console.log("played move synced");
  } finally {
    await browser?.close();
    child?.kill();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
