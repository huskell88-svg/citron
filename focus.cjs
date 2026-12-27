const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.CHANNEL || "msedge",
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 320, height: 568 },
      hasTouch: true,
      isMobile: true,
    });
    await p.goto(require("url").pathToFileURL("public/index.html").href);
    for (const theme of ["light", "dark"]) {
      await p.evaluate((theme) => {
        setThemeMode(theme);
        openFX();
      }, theme);
      const hints = p.locator("#fx-hints");
      const shadows = () =>
        p.evaluate(() =>
          ["", "ok", "new", "sel"].map((cls) => {
            const el = document.createElement("div");
            el.className = "card " + cls;
            document.body.append(el);
            const shadow = getComputedStyle(el).boxShadow;
            el.remove();
            return shadow;
          }),
        );
      const on = await shadows();
      assert.notEqual(on[0], on[1]);
      assert.notEqual(on[0], on[2]);
      await hints.tap({ timeout: 2000 });
      const off = await shadows();
      assert.deepEqual(off, [off[0], off[0], off[0], on[3]]);
      await p.reload();
      await p.evaluate(() => openFX());
      assert.equal(await hints.isChecked(), false);
      await hints.tap({ timeout: 2000 });
      assert.deepEqual(await shadows(), on);
    }
    for (const expected of [false, true, false]) {
      await p.reload();
      await p.evaluate(() => {
        setFX("balanced");
        openFX();
      });
      const box = p.locator("#fx-focus");
      assert.equal(await box.isChecked(), expected);
      assert.equal(
        await p.evaluate(() => {
          setFocus(true);
          return $("focus").classList.contains("on");
        }),
        expected,
      );
      await box.tap({ timeout: 2000 });
      assert.equal(await box.isChecked(), !expected);
      assert.equal(
        await p.evaluate(() => {
          setFocus(true);
          return $("focus").classList.contains("on");
        }),
        !expected,
      );
    }
    await p.evaluate(() => setFX("off"));
    assert(await p.locator("#fx-focus").isDisabled());
    console.log("Focus toggle and persistence OK");
  } finally {
    await browser.close();
  }
})();
