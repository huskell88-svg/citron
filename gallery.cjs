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
    await p.evaluate(() => {
      setThemeMode("dark");
      setFX("balanced");
      openFX();
    });
    const names = new Set();
    for (let i = 0; i < 5; i++) {
      await p.waitForFunction(
        () => document.querySelectorAll("#sleeves .in-view").length === 5,
        null,
        { timeout: 3500 },
      );
      const ids = await p.evaluate(() =>
        Array.from($("sleeves").children, (b) => {
          const e = b.querySelector("svg>g"),
            a = e.getAnimations()[0];
          if (
            !a ||
            a.playState !== "running" ||
            !document.getElementById("moving-" + b.dataset.sleeve)
          )
            throw Error("missing " + b.dataset.sleeve);
          return b.dataset.sleeve;
        }),
      );
      for (const id of ids) {
        names.add(id);
        await p.evaluate((id) => pickSleeve(id), id);
      }
      await p.locator("#sleeve-nav button").last().tap();
    }
    assert.equal(names.size, 25);
    await p.evaluate(() => closeFX());
    assert.equal(await p.locator("#sleeves svg").count(), 0);
    await p.setViewportSize({ width: 320, height: 350 });
    await p.evaluate(() => {
      openFX();
      $("fx-dialog").scrollTop = 9999;
    });
    await p.waitForFunction(
      () => !document.querySelector("#sleeves .in-view"),
      null,
      { timeout: 3000 },
    );
    assert(
      await p.evaluate(() =>
        [...document.querySelectorAll("#sleeves svg>g")].every(
          (e) => !e.getAnimations().length,
        ),
      ),
    );
    await p.evaluate(() => {
      setFX("off");
      openFX();
      $("fx-dialog").scrollTop = 0;
    });
    await p.waitForFunction(
      () => document.querySelector("#sleeves .in-view"),
      null,
      { timeout: 3000 },
    );
    assert(
      await p.evaluate(() =>
        [...document.querySelectorAll(".sleeve>g")].every(
          (e) => !e.getAnimations().length,
        ),
      ),
    );
    console.log("25 animated designs, closed, scrolled and disabled states OK");
    if (process.env.SHOTS) {
      await p.setViewportSize({ width: 560, height: 862 });
      await p.evaluate(() => {
        closeFX();
        document.getElementById("game").remove();
        const el = document.createElement("div");
        el.id = "gallery";
        el.style =
          "position:fixed;z-index:999999;inset:0;background:#10172a;display:grid;grid-template-columns:repeat(5,1fr);padding:16px;gap:12px;text-align:center;color:#fff;font-size:13px";
        el.innerHTML = sleeveIds
          .map((id, i) => "<div>" + sleeveArt(id) + sleeveNames[i] + "</div>")
          .join("");
        document.body.append(el);
      });
      await p.screenshot({ path: "../gallery19.png" });
    }
  } finally {
    await b.close();
  }
})();
