const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const url = process.env.BASE_URL || "http://127.0.0.1:3198";
(async () => {
  const child = process.env.BASE_URL
    ? null
    : require("node:child_process").fork("./server.js", [], {
        env: { ...process.env, PORT: 3198 },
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
        await p.locator("#party-size").selectOption("3");
        await p.evaluate(() => setBotsEnabled(true));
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

    for (const p of pages) {
      assert.equal(await p.evaluate(() => playerTitle(2)), "Ника (бот)");
      assert((await p.locator("#seat-2 .tag").textContent()).includes("Ника"));
    }
    for (const [i, q, expected] of [
      [0, "readyQ", ["readyYes", "inGame"]],
      [1, "howQ", ["fine", "great"]],
      [0, "cardsQ", ["secret", "mystery"]],
      [1, "againQ", ["againYes", "whyNot"]],
      [0, "hello", ["hello", "welcome", "luck"]],
    ]) {
      const p = pages[i];
      await p.locator("#emote-btn").tap();
      await p
        .locator("#emote-grid button")
        .filter({ hasText: await p.evaluate((q) => EMOTES[q], q) })
        .first()
        .tap();
      for (const page of pages)
        await page.waitForFunction(
          (ids) => ids.includes(speech.get(2)?.id),
          expected,
        );
      const lines = await Promise.all(
        pages.map((page) => page.locator("#seat-2 .speech").textContent()),
      );
      assert.equal(lines[0], lines[1]);
      console.log(q, lines[0]);
    }
    for (const p of pages) {
      assert.equal(await p.evaluate(() => net.rev), p === a ? 1 : 2);
      await p.evaluate(() => submitNetAction(chooseBotAction(net.player)));
      await a.waitForFunction((i) => net.rev > i, p === a ? 1 : 2);
    }
    await a.waitForFunction(() => net.rev >= 4);
    assert.deepEqual(errors, []);
    console.log("Bot played after chat");
  } finally {
    await browser?.close();
    child?.kill();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
