const { fork } = require("node:child_process"),
  { once } = require("node:events"),
  assert = require("node:assert/strict"),
  WebSocket = require("ws");
(async () => {
  let session;
  for (let i = 0; i < 2; i++) {
    const child = fork("./server.js", [], {
      silent: true,
      env: { ...process.env, PORT: "3189" },
    });
    try {
      await once(child.stdout, "data");
      const ws = new WebSocket("ws://127.0.0.1:3189/ws");
      await once(ws, "open");
      ws.send(
        JSON.stringify(
          i
            ? { ...session, type: "resume" }
            : { type: "create", capacity: 2, humans: 2 },
        ),
      );
      const [data] = await once(ws, "message");
      session = JSON.parse(data);
      assert.equal(session.type, i ? "error" : "session");
      ws.close();
    } finally {
      child.kill();
      await once(child, "exit");
    }
  }
  console.log("After restart:", session.message);
})();
