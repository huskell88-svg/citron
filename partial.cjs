const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  let b = await chromium.launch({ channel: process.env.CHANNEL || "msedge" });
  try {
    const p = await b.newPage({
      viewport: { width: 393, height: 852 },
      isMobile: true,
      hasTouch: true,
    });
    await p.goto(require("url").pathToFileURL("public/index.html").href);
    for (const n of [3, 4]) {
      await p.evaluate((n) => {
        setFX("off");
        newGame();
        G.turn = 0;
        busy = false;
        G.players[0].hand = Array.from({ length: n }, (_, s) => ({ v: 14, s }));
        G.deck = [];
        render();
      }, n);
      const card = (i) => p.locator("#hand .card").nth(i);
      await card(n-1).tap({ timeout: 2000 });
      assert.equal(await p.locator("#hand .sel").count(), n === 3 ? 1 : 4);
      if (n === 3) {
        await card(1).tap();
        await card(2).tap();
        await card(2).tap();
        assert.deepEqual(await p.evaluate(() => G.sel), [1, 2]);
      }
      const r = await card(n === 3 ? 1 : 3).boundingBox();
      await p.mouse.move(r.x + r.width / 2, r.y + 10);
      await p.mouse.down();
      await p.mouse.move(r.x + r.width / 2, r.y - 100);
      assert.equal(
        await p.locator("#drag-layer .card").count(),
        n === 3 ? 2 : 4,
      );
      await p.mouse.up();
      await p.waitForTimeout(250);
      assert.equal(
        await p.evaluate(() => G.players[0].hand.length),
        n === 3 ? 1 : 0,
      );
      console.log(n, "tap and drag passed");
    }
  } finally {
    await b.close();
  }
})();

