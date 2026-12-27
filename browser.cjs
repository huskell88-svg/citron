const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const url = process.env.BASE_URL || "http://127.0.0.1:3191";
(async () => {
  const child = process.env.BASE_URL
    ? null
    : require("child_process").fork("./server.js", [], {
        env: { ...process.env, PORT: 3191 },
      });
  try {
    const browser = await chromium.launch({
        channel: process.env.CHANNEL || "msedge",
      }),
      errors = [];
    try {
      async function page() {
        const p = await browser.newPage({
          viewport: { width: 393, height: 852 },
          isMobile: true,
          hasTouch: true,
        });
        p.setDefaultTimeout(8000);
        p.on("pageerror", (e) => {
          errors.push(e.message);
          console.error(e.stack.slice(0, 400));
        });
        await p.addInitScript(() => {
          localStorage.setItem("cards.fx", "off");
          window.tasks = [];
          new PerformanceObserver((l) =>
            tasks.push(...l.getEntries().map((e) => e.duration)),
          ).observe({ type: "longtask", buffered: true });
        });
        await p.goto(url);
        await p.waitForFunction(
          () => typeof G !== "undefined" && G.players.length,
        );
        return p;
      }
      const a = await page(),
        b = await page();
      const cdp = await a.context().newCDPSession(a);
      await cdp.send("Performance.enable");
      async function stats() {
        await cdp.send("HeapProfiler.collectGarbage");
        console.log(
          Object.fromEntries(
            (await cdp.send("Performance.getMetrics")).metrics
              .filter((x) =>
                [
                  "TaskDuration",
                  "LayoutCount",
                  "LayoutDuration",
                  "JSHeapUsedSize",
                  "Nodes",
                  "JSEventListeners",
                ].includes(x.name),
              )
              .map((x) => [x.name, x.value]),
          ),
        );
      }
      await stats();
      console.log(
        "load",
        await a.evaluate(() => [
          performance.getEntriesByType("navigation")[0].transferSize,
          performance.now(),
          fxMode,
          typeof THREE,
        ]),
      );
      for (const width of [320, 375, 390, 393, 414, 430]) {
        await a.setViewportSize({
          width,
          height:
            width === 320
              ? 568
              : width === 393
                ? 852
                : Math.round(width * 2.03),
        });
        await a.waitForTimeout(500);
        console.log(
          width,
          await a.evaluate(() => [
            document.documentElement.scrollWidth,
            ...[...document.querySelectorAll("#game button,#me .card")]
              .filter((el) => {
                let r = el.getBoundingClientRect();
                return (
                  r.width &&
                  getComputedStyle(el).visibility === "visible" &&
                  (r.left < -1 ||
                    r.right > innerWidth + 1 ||
                    r.bottom > innerHeight + 1 ||
                    r.top < -1)
                );
              })
              .map((el) => [
                el.id || el.className,
                el.getBoundingClientRect().toJSON(),
              ]),
          ]),
        );
      }
      for (const mode of ["balanced", "full", "off"]) {
        await a.evaluate((m) => {
          setThemeMode(m === "full" ? "dark" : "light");
          setFX(m);
        }, mode);
        await a.waitForTimeout(600);
        console.log(
          mode,
          await a.evaluate(async () => {
            let start = performance.now(),
              n = 0;
            while (performance.now() - start < 1000) {
              await new Promise(requestAnimationFrame);
              n++;
            }
            return [
              fxMode,
              document.documentElement.dataset.theme,
              !!meshRenderer,
              n,
              performance.memory.usedJSHeapSize,
              tasks.splice(0, 20),
            ];
          }),
        );
      }
      await stats();
      await a.evaluate(() => openNet());
      await a.locator("#lan-create").click();
      await a.waitForFunction(() => wsSession);
      const code = await a.evaluate(() => wsSession.room);
      await b.evaluate(() => openNet());
      await b.locator("#room-name").fill(code);
      await b.locator("#lan-join").click();
      const pages = [a, b];
      const sync = (rev) =>
        Promise.all(
          pages.map((p) =>
            p.waitForFunction(
              (rev) => net.active && !net.linkDown && net.rev >= rev,
              rev,
              { polling: 20 },
            ),
          ),
        );
      await sync(1);
      let base = 1;
      for (let round = 0; round < 3; round++) {
        for (let rev = base; rev <= base + 800; rev++) {
          const [turn, won] = await a.evaluate(() => [G.turn, net.won]);
          if (won !== null) {
            console.log("won", won, rev);
            await a.locator("#ovb").click();
            await sync(rev + 1);
            base = rev + 1;
            await stats();
            break;
          }
          if (rev === 6) {
            await b.reload();
            await sync(rev);
          }
          if (rev === 10) {
            await b.context().setOffline(true);
            await b.evaluate(() => ws.close());
            await b.waitForTimeout(300);
            await b.context().setOffline(false);
            await sync(rev);
          }
          if (rev === 12)
            await pages[turn].evaluate(() => {
              const send = ws.send.bind(ws);
              ws.send = (data) => {
                ws.send = send;
                setTimeout(() => send(data), 3100);
              };
            });
          if (rev === 15)
            await b.evaluate(() => {
              setFX("balanced");
              Element.prototype.animate = () => ({
                finished: new Promise(() => {}),
              });
            });
          await pages[turn].evaluate(() => {
            if (!canAct())
              throw Error(
                "locked " + [net.rev, net.player, busy, net.awaiting],
              );
            const x = chooseBotAction(net.player);
            if (x.kind === "play") {
              G.sel = x.idxs;
              playBtn();
            } else if (x.kind === "blind") playBlind(x.i);
            else takePile();
          });
          await sync(rev + 1);
          assert(rev < base + 800);
        }
      }
      console.log(
        "post",
        await a.evaluate(() => [
          net.rev,
          net.won,
          tasks.length,
          performance.memory.usedJSHeapSize,
        ]),
      );
      await stats();
      await a.evaluate(() => {
        leaveNet();
        soloBots();
      });
      await a.waitForFunction(() => net.role === "solo" && net.active);
      await a.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await a.context().setOffline(true);
      await a.reload();
      await a.waitForFunction(() => G.players.length > 0);
      console.log("offline reload OK");
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  } finally {
    child?.kill();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
