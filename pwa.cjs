const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const url = process.env.BASE_URL || "http://127.0.0.1:3195";
(async () => {
  const child = process.env.BASE_URL
    ? null
    : require("node:child_process").fork("./server.js", [], {
        env: { ...process.env, PORT: 3195 },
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
    for (let i = 0; i < 3; i++) {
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
        await p.evaluate(() => setBotsEnabled(false));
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
    const a = pages[0];
    for (const p of pages)
      assert.deepEqual(
        await p.evaluate(() =>
          G.players.map(
            (_, i) =>
              document
                .querySelector("#seat-" + i + " [data-icon]")
                .title.split(" · ")[0],
          ),
        ),
        ["Алиса", "Борис", "Даша"],
      );
    await pages[1].evaluate(() => {
      openNicknames();
      $("nick-fields").querySelector("input").value = "Борислав";
      $("nick-form").requestSubmit();
    });
    for (const p of pages)
      await p.waitForFunction(() => G.players[1].name === "Борислав");
    console.log("names synchronized");
    const layout = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 393, height: 852 },
    });
    await layout.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: true });
      localStorage.setItem("cards.fx", "off");
    });
    layout.on("pageerror", (e) => errors.push(e.message));
    await layout.goto(url);
    await layout.evaluate(() => {
      net.role = "solo";
      net.active = net.connected = true;
      net.player = 0;
      G = makeGame(5, 5);
      G.players.forEach(
        (p, i) =>
          (p.name = ["Кристина", "Александр", "Даша", "Максим", "Екатерина"][
            i
          ]),
      );
      G.pile = [{ v: 5, s: 1, rot: 12 }];
      G.players[0].hand = [
        { v: 8, s: 0 },
        { v: 8, s: 1 },
        { v: 11, s: 2 },
      ];
      G.sel = [0, 1];
      busy = false;
      render();
    });
    const failures = [];
    for (const [width, height] of [
      [320, 568],
      [375, 667],
      [390, 844],
      [393, 852],
      [414, 896],
      [430, 932],
    ]) {
      await layout.setViewportSize({ width, height });
      const inset = width >= 390 ? 59 : 0;
      await layout.evaluate((inset) => {
        const style =
          document.getElementById("insets") || document.createElement("style");
        style.id = "insets";
        style.textContent =
          ":root{--safe-top:" +
          inset +
          "px;--safe-bottom:" +
          (inset ? 34 : 0) +
          "px}";
        document.head.append(style);
        queueViewportLayout();
      }, inset);
      await layout.waitForTimeout(300);
      const issues = await layout.evaluate(async () => {
        const issues = [],
          pos = (el) => {
            const r = el.getBoundingClientRect();
            return [r.left, r.top, r.width, r.height].map(Math.round);
          };
        const anchor = pos($("burger-toggle"));
        for (const turn of [0, 1, 2, 3, 4, 0]) {
          G.turn = turn;
          render();
          showEmote("welcome", turn);
          await new Promise(requestAnimationFrame);
          if (
            JSON.stringify(pos($("burger-toggle"))) !== JSON.stringify(anchor)
          )
            issues.push("menu");
          if (
            document.querySelectorAll(".on-turn").length !== 1 ||
            !$("seat-" + turn).classList.contains("on-turn")
          )
            issues.push("active");
          for (const bubble of document.querySelectorAll("#top .speech")) {
            const r = bubble.getBoundingClientRect(),
              seat = bubble.closest(".seat");
            const label = bubble.querySelector(".speech-text"),
              range = document.createRange();
            range.selectNodeContents(label);
            if (
              range.getClientRects().length > 2 ||
              label.scrollWidth > label.clientWidth + 1
            )
              issues.push("speech wraps");
            if (
              r.top <
                seat.querySelector(".tag").getBoundingClientRect().bottom - 1 ||
              r.bottom >
                seat.querySelector(".player-base").getBoundingClientRect().top +
                  1
            )
              issues.push("speech overlap");
          }
          if (document.documentElement.scrollWidth > innerWidth)
            issues.push("scroll");
          for (const el of document.querySelectorAll(
            "#burger-toggle,#me button,#me .card:not(.offpage),#top .card,.speech,#pile .card,.tag,.self-name",
          )) {
            const r = el.getBoundingClientRect();
            if (!r.width || getComputedStyle(el).visibility === "hidden")
              continue;
            if (
              r.left < -1 ||
              r.top < -1 ||
              r.right > innerWidth + 1 ||
              r.bottom > innerHeight + 1
            )
              issues.push([el.id || el.className, pos(el)]);
          }
        }
        return issues;
      });
      console.log(width, issues.slice(0, 3));
      failures.push(...issues);
      if (process.env.SHOTS && (width === 320 || width === 393))
        await layout.screenshot({ path: "../layout-" + width + ".png" });
      const before = await layout.locator("#burger-toggle").boundingBox();
      await layout.setViewportSize({ width, height: height - 44 });
      await layout.waitForTimeout(150);
      assert.deepEqual(
        await layout.locator("#burger-toggle").boundingBox(),
        before,
      );
      await layout.locator("#burger-toggle").click();
      await layout.locator("#burger-menu").waitFor();
      await layout.evaluate(() => closeBurger());
    }
    await layout.close();
    await a.bringToFront();
    await a.evaluate(() => {
      window.seen = {};
      new MutationObserver((records) => {
        for (const r of records)
          for (const el of r.addedNodes)
            for (const cls of ["flight-card", "take-flight", "ws-burn"])
              if (el.classList?.contains(cls)) seen[cls] = (seen[cls] || 0) + 1;
      }).observe(document.body, { subtree: true, childList: true });
    });
    for (let n = 0; n < 400; n++) {
      const [rev, turn, won, seen] = await a.evaluate(() => [
        net.rev,
        G.turn,
        net.won,
        window.seen,
      ]);
      if (won !== null) break;
      const slow = !seen["ws-burn"];
      await pages[turn].evaluate(() => {
        if (!canAct()) throw Error("locked");
        submitNetAction(chooseBotAction(net.player));
      });
      await Promise.all(
        pages.map((p) =>
          p.waitForFunction((r) => net.rev > r, rev, { polling: 25 }),
        ),
      );
      if (slow && (await a.evaluate(() => !G.pile.length)))
        await a.waitForTimeout(720);
    }
    await a.waitForTimeout(1800);
    const info = await a.evaluate(() => ({
      seen,
      won: net.won,
      left: document.querySelectorAll(
        ".take-flight,.flight-card,.ws-burn,.ws-arriving",
      ).length,
    }));
    console.log(info);
    assert.notEqual(info.won, null);
    assert(
      info.seen["flight-card"] &&
        info.seen["take-flight"] &&
        info.seen["ws-burn"],
    );
    assert.equal(info.left, 0);
    assert.deepEqual(errors, []);
    assert.equal(failures.length, 0);
  } finally {
    await browser?.close();
    child?.kill();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
