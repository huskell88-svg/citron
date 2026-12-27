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
