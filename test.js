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
for (const zone of ["hand", "open"]) {
  for (const [rank, n, top, allowed, burn] of [
    [14, 4, 13, true, true],
    [12, 4, 14, false, false],
    [12, 4, 11, true, true],
    [6, 4, 7, true, true],
    [8, 3, 6, true, false],
    [8, 3, 7, false, false],
    [7, 2, 7, true, false],
    [5, 2, 7, true, false],
    [10, 4, 8, true, true],
    [10, 1, 7, false, false],
    [10, 2, 7, false, false],
    [10, 3, 7, false, false],
    [10, 4, 7, false, false],
    [8, 4, 7, false, false],
    [10, 1, 8, true, true],
  ]) {
    const g = engine(3, 3),
      p = g.state.players[0];
    p.hand = [];
    p[zone] = Array.from({ length: n }, (_, s) => ({ v: rank, s }));
    g.state.pile = [{ v: top, s: 0 }];
    g.state.deck = [];
    const move = (k) =>
      g.move(0, {
        kind: "play",
        z: zone,
        idxs: Array.from({ length: k }, (_, i) => i),
      });
    const before = JSON.stringify(g.state);
    for (let k = 1; k < n && (n === 4 || !allowed); k++) {
      assert(!move(k).ok);
      assert.equal(JSON.stringify(g.state), before);
    }
    const result = move(n);
    assert.equal(result.ok, allowed);
    if (allowed) {
      assert.equal(!!result.event.burn, burn);
      assert.equal(g.state.pile.length, burn ? 0 : n + 1);
      assert.equal(g.state.turn, 1);
    }
  }
}
console.log("30 rank-group regression cases passed");

for (let v = 2; v <= 14; v++) {
  for (const empty of [true, false]) {
    const g = engine(3, 3);
    const p = g.state.players[0];
    p.hand = Array.from({ length: 4 }, (_, s) => ({ v, s }));
    g.state.pile = empty ? [] : [{ v: v === 2 ? 14 : 2, s: 0 }];
    const result = g.move(0, { kind: "play", z: "hand", idxs: [0, 1, 2, 3] });
    assert(result.ok && result.event.burn);
    assert.equal(result.event.extraTurn, empty);
    assert.equal(g.state.turn, empty ? 0 : 1);
    assert.equal(g.state.pile.length, 0);
  }
}
console.log("26 empty and occupied table turn checks passed");

for (const zone of ["hand", "open"])
  for (const v of [5, 14])
    for (const count of [2, 3])
      for (let k = 1; k <= count; k++) {
        const g = engine(3, 3),
          p = g.state.players[0];
        p.hand = [];
        g.state.deck = [];
        g.state.pile = [{ v: 4, s: 0 }];
        p[zone] = Array.from({ length: count }, (_, s) => ({ v, s }));
        const idxs = [2, 0, 1].filter((i) => i < count).slice(0, k);
        const result = g.move(0, { kind: "play", z: zone, idxs });
        assert(result.ok && !result.event.burn);
        assert.deepEqual(
          result.event.cards.map((c) => c.s),
          idxs,
        );
        assert.equal(p[zone].length, count - k);
      }
console.log("20 partial and full pair/triple plays passed");

for (const groups of [
  [2, 2],
  [1, 3],
  [3, 1],
  [1, 1, 2],
  [2, 1, 1],
  [1, 2, 1],
  [1, 1, 1, 1],
]) {
  const g = engine(groups.length, groups.length);
  g.state.deck = [];
  g.state.pile = [{ v: 4, s: 0 }];
  let suit = 0;
  groups.forEach((n, i) => {
    g.state.players[i].hand = Array.from({ length: n }, () => ({
      v: 12,
      s: suit++,
    }));
    const r = g.move(i, {
      kind: "play",
      z: "hand",
      idxs: Array.from({ length: n }, (_, k) => k),
    });
    assert(r.ok);
    assert.equal(!!r.event.burn, suit === 4);
    if (suit === 4) {
      assert(r.event.chmyr);
      assert.equal(r.event.extraTurn, false);
      assert.equal(g.state.pile.length, 0);
      assert.equal(g.state.turn, 0);
    }
  });
}
{
  const g = engine(2, 2);
  g.state.pile = [
    { v: 11, s: 0 },
    { v: 11, s: 1 },
  ];
  g.state.players[0].hand = [
    { v: 12, s: 0 },
    { v: 12, s: 1 },
  ];
  const r = g.move(0, { kind: "play", z: "hand", idxs: [0, 1] });
  assert(r.ok && !r.event.burn && g.state.pile.length === 4);
}
console.log("7 shared four-of-a-kind cases and mixed pairs passed");
