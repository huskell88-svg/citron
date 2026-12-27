const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHANNEL || "msedge",
  });
  try {
    const p = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 420, height: 848 },
    });
    await p.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: true });
      localStorage.setItem("cards.theme", "dark");
      localStorage.setItem("cards.fx", "balanced");
    });
    await p.goto(
      process.env.BASE_URL ||
        require("url").pathToFileURL("public/index.html").href,
    );
    await p.evaluate(() => {
      net.role = "solo";
      net.active = net.connected = true;
      net.player = 1;
      G = makeGame(2, 2);
      G.turn = 0;
      G.deadline = Date.now() + 120000;
      G.pile = [{ v: 9, s: 1, rot: 12 }];
      busy = false;
      render();
      clearTimeout(toastTimer);
      $("toast").classList.remove("show");
      openNet();
      $("net-setup").hidden = false;
      $("room-name").focus();
    });
    await p.setViewportSize({ width: 420, height: 480 });
    await p.evaluate(() => {
      document.body.scrollTop = 68;
      window.scrollTo(0, 68);
      closeNet();
    });
    await p.setViewportSize({ width: 420, height: 848 });
    await p.waitForTimeout(800);
    const snap = () =>
      p.evaluate(() => {
        let pos = (id) =>
          Math.round(document.getElementById(id).getBoundingClientRect().top);
        return [
          document.body.scrollTop,
          window.scrollY,
          ...[
            "game",
            "burger-toggle",
            "status-line",
            "turn-clock",
            "seat-0",
          ].map(pos),
        ];
      });
    console.log("after keyboard", await snap());
    await p.evaluate(() => {
      document.body.scrollTop = 68;
      window.scrollTo(0, 68);
      window.dispatchEvent(new Event("pageshow"));
    });
    await p.waitForTimeout(700);
    const result = await snap();
    console.log("after restore", result);
    if (process.env.SHOTS)
      await p.screenshot({ path: "../" + process.env.SHOTS + ".png" });
    assert(
      result[2] === 0 &&
        Math.abs(result[3] - result[4]) <= 2 &&
        result[5] >= 0 &&
        result[6] >= result[4] + 34,
    );
  } finally {
    await browser.close();
  }
})();
