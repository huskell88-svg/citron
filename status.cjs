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
      viewport: { width: 393, height: 852 },
    });
    await p.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: true });
      localStorage.setItem("cards.fx", "balanced");
    });
    await p.goto(
      process.env.BASE_URL ||
        require("url").pathToFileURL("public/index.html").href,
    );
    let count = 0,
      max = 0;
    for (const width of [393, 320, 375, 390, 414, 420, 430]) {
      await p.setViewportSize({
        width,
        height: width === 320 ? 568 : width === 393 ? 852 : width * 2,
      });
      await p.evaluate(() => {
        syncAppViewport();
        clearTimeout(toastTimer);
        $("turn-clock").hidden = false;
      });
      for (const theme of ["dark", "light"]) {
        const result = await p.evaluate((theme) => {
          setThemeMode(theme);
          const measure = (id) => {
            const r = $(id).getBoundingClientRect();
            return {
              delta: (r.left + r.right - innerWidth) / 2,
              clear:
                r.left > $("burger-toggle").getBoundingClientRect().right &&
                r.right < $("turn-clock").getBoundingClientRect().left &&
                r.top >= 0,
            };
          };
          $("toast").classList.remove("show");
          $("info").textContent = "Ход: Игрок 2";
          const info = measure("info");
          showToast("Ход: Игрок 2");
          const toast = measure("toast");
          showToast("Игрок 2 взял стопку. Ход переходит следующему игроку.");
          const long = measure("toast");
          showToast("Ход: Игрок 2");
          return [info, toast, long];
        }, theme);
        if (width === 393 && theme === "dark") {
          console.log(result);
          await p.waitForTimeout(300);
          if (process.env.SHOTS)
            await p.screenshot({ path: "../" + process.env.SHOTS + ".png" });
        }
        for (const item of result) {
          max = Math.max(max, Math.abs(item.delta));
          count++;
          assert(item.clear && Math.abs(item.delta) < 0.6);
        }
      }
    }

    for (const width of [320, 393, 430]) {
      await p.setViewportSize({ width, height: width === 320 ? 568 : 852 });
      for (const theme of ["dark", "light"]) {
        await p.evaluate((theme) => {
          setThemeMode(theme);
          syncAppViewport();
        }, theme);
        for (const id of [
          "burger-panel",
          "nick-panel",
          "net-panel",
          "fx-panel",
          "emote-menu",
        ]) {
          await p.evaluate((id) => {
            ({
              "burger-panel": toggleBurger,
              "nick-panel": openNicknames,
              "net-panel": openNet,
              "fx-panel": openFX,
              "emote-menu": () => {
                net.connected = true;
                toggleEmotes();
              },
            })[id]();
          }, id);
          const x = p
            .locator("#" + id + ' button[aria-label^="Закрыть"]')
            .first();
          await x.waitFor({ timeout: 1500 });
          await p.waitForTimeout(200);
          const b = await x.boundingBox();
          const style = await x.evaluate((el) => [
            getComputedStyle(el).borderRadius,
            getComputedStyle(el).borderTopWidth,
          ]);
          assert(
            b.width === 44 &&
              b.height === 44 &&
              b.x >= 0 &&
              b.x + 44 <= width &&
              b.y >= 0 &&
              style.join() === "50%,2px",
            JSON.stringify({ id, b, style }),
          );
          await p.touchscreen.tap(b.x + 5, b.y + 22);
          await x.waitFor({ state: "hidden", timeout: 1200 });
          await p.evaluate(() => (net.connected = false));
        }
      }
    }
    console.log(count, "centered, max offset", max);
  } finally {
    await browser.close();
  }
})();
