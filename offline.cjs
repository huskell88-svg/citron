const { chromium } = require("playwright"),
  { pathToFileURL } = require("node:url");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHANNEL || "msedge",
  });
  try {
    const page = await browser.newPage({ offline: true });
    page.on("pageerror", (e) => {
      throw e;
    });
    await page.addInitScript(() => {
      const timer = window.setTimeout.bind(window);
      window.setTimeout = (fn, ms, ...a) =>
        timer(fn, ms >= 1300 && ms <= 3100 ? 30 : ms, ...a);
    });
    await page.goto(pathToFileURL(process.argv[2] || "Citron.html").href);
    await page.evaluate(() => setFX("full"));
    await page.waitForFunction(() => !!meshRenderer);
    await page.evaluate(() => {
      setFX("off");
      $("party-size").value = "2";
      soloBots();
    });
    await page.waitForFunction(() => net.active);
    await page.evaluate(() => {
      const timer = setInterval(() => {
        if (net.won !== null) clearInterval(timer);
        else if (canAct()) submitNetAction(chooseBotAction(0));
      }, 100);
    });
    await page.waitForFunction(() => net.won !== null, null, {
      timeout: 240000,
    });
    console.log(
      "offline solo finished",
      await page.evaluate(() => [net.won, net.rev]),
    );
  } finally {
    await browser.close();
  }
})();
