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
    for (const theme of ["light", "dark"]) {
      await p.evaluate((theme) => {
        setThemeMode(theme);
        setFX("balanced");
        net.active = net.connected = true;
        net.player = 0;
        render();
      }, theme);
      const tilt = (x) =>
        p.evaluate((x) => {
          gyro.x = gyro.tx = x;
          lastFXFrame = 0;
          lastPaintFrame = 0;
          paintSettled = false;
          loop(performance.now() + 100);
          const vals = (el) => [
            getComputedStyle(el, "::after").backgroundImage,
            getComputedStyle(el, "::after").filter,
          ];
          return [
            vals($("emote-btn")),
            vals($("hand-toggle")),
            vals($("fx-btn")),
            $("me").style.getPropertyValue("--gyroRY"),
          ];
        }, x);
      const first = await tilt(12),
        next = await tilt(-12);
      for (let i = 0; i < 2; i++) {
        assert.notEqual(first[i][0], next[i][0]);
        assert.notEqual(first[i][1], next[i][1]);
      }
      assert.deepEqual(first[2], next[2]);
      assert.notEqual(first[3], next[3]);
      if (process.env.SHOTS && theme === "light")
        await p.screenshot({ path: "../table17.png" });
      await p.evaluate(() => toggleBurger());
      const one = await tilt(15),
        two = await tilt(-15);
      assert.deepEqual(one.slice(0, 2), two.slice(0, 2));
      assert.equal(two[3], "");
      assert.notEqual(one[2][0], two[2][0]);
      assert.notEqual(one[2][1], two[2][1]);
      if (process.env.SHOTS && theme === "light")
        await p.screenshot({ path: "../menu17.png" });
      await p.evaluate(() => closeBurger());
      const after = await tilt(12);
      assert.deepEqual(after, first);
      await p.evaluate(() => setFX("off"));
      assert(
        await p.evaluate(() => !$("me").style.getPropertyValue("--prismAngle")),
      );
      console.log(theme, "menu and table passed");
    }
  } finally {
    await b.close();
  }
})();
