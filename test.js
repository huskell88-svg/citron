const assert = require("node:assert/strict");
const { engine } = require("./rules");
for (let n = 2; n <= 5; n++)
  for (let run = 0; run < 30; run++) {
    const g = engine(n, 2);
    let moves = 0;
    while (g.won === null && moves < 3000) {
      const i = g.state.turn;
      const a = g.chooseBotAction(i);
      const r = g.move(i, a);
      assert(r.ok, r.message);
      for (let j = 0; j < n; j++) {
        const v = g.view(j);
        assert.equal(v.turn, g.state.turn);
        assert.deepEqual(v.pile, g.state.pile);
        assert(v.deck.every((c) => c === null));
        for (let k = 0; k < n; k++) {
          assert(v.players[k].closed.every((c) => c === null));
          if (k !== j) assert(v.players[k].hand.every((c) => c === null));
        }
      }
      moves++;
    }
    assert.notEqual(g.won, null, "game did not finish");
  }
console.log("120 complete simulated games passed (2–5 players)");
