const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHANNEL || "msedge",
  });
  try {
    for (const width of [320, 393, 430, 1280]) {
      const p = await browser.newPage({
        viewport: {
          width,
          height: width === 320 ? 568 : width === 1280 ? 800 : 852,
        },
        isMobile: width < 500,
      });
      if (width < 500)
        await p.addInitScript(() =>
          Object.defineProperty(navigator, "standalone", { value: true }),
        );
      await p.goto(require("url").pathToFileURL("public/index.html").href);
      await p.addStyleTag({
        content: "#space-bg,#star-drift,.star-layer{display:none!important}",
      });
      for (const mode of ["balanced", "full"])
        for (const online of [true, false]) {
          await p.evaluate(
            ({ mode, online }) => {
              setFX(mode);
              G.pile = G.deck.splice(-3);
              render();
              if (online) wsBurn(G.pile);
              else burnSequence();
              const word = document.querySelector(".burn-word,.ws-burn strong");
              const a = word.getAnimations()[0];
              a.pause();
              a.currentTime = a.effect.getTiming().duration / 2;
            },
            { mode, online },
          );

          const result = await p.evaluate(() => {
            const el = document.querySelector(".burn-word,.ws-burn strong"),
              r = el.getBoundingClientRect(),
              s = getComputedStyle(el);
            const x = r.left + r.width / 2,
              y = r.top + r.height / 2;
            el.style.pointerEvents = "auto";
            return [
              s.animationName,
              Number(s.opacity),
              document.elementFromPoint(x, y) === el,
              el.innerText,
              el.parentElement === document.body,
            ];
          });
          console.log(width, mode, online, result);
          assert(
            result[0] === "burnWord" &&
              result[1] > 0.8 &&
              result[2] &&
              result[3] === "Бито!" &&
              (width === 1280 || result[4]),
          );

          await p.evaluate(() =>
            document
              .querySelector(".burn-word,.ws-burn strong")
              ?.getAnimations()[0]
              ?.play(),
          );
          await p.waitForSelector(".burn-word,.ws-burn strong", {
            state: "detached",
            timeout: 3500,
          });
          assert.equal(
            await p.locator(".burn-word,.ws-burn strong").count(),
            0,
          );
        }
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
