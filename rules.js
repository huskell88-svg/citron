function engine(players, humans, names = []) {
  let G,
    net = { won: null };
  const playerTitle = (i) => G.players[i].name || "Игрок " + (i + 1);
  const zn = (p) =>
    p.hand.length ? "hand" : p.open.length ? "open" : "closed";
  function canPlay(c) {
    if (c.j || c.v === 2) return true;
    const t = G.pile[G.pile.length - 1];
    if (!t) return true;
    if (t.v === 7) return c.v <= 7;
    if (c.v === 10) return t.v <= 10;
    return c.v >= t.v;
  }
  const getsExtraBurnTurn = (cards, emptyBefore) =>
    !!(emptyBefore && (isChmyr(cards) || cards[0]?.j || cards[0]?.v === 10));
  const isChmyr = (cards) =>
    cards.length === 4 && cards.every((c) => c && !c.j && c.v === cards[0].v);
  const canGroup = (cards) =>
    !!cards[0] &&
    cards.every((c) => c && c.v === cards[0].v) &&
    canPlay(cards[0]);
  function hasLegalReply(me) {
    const zone = zn(me);
    if (zone === "closed") return me.closed.length > 0;
    return me[zone].some(canPlay);
  }
  function canTakePile(me) {
    return G.pile.length > 0 && !hasLegalReply(me);
  }

  function refill(me) {
    while (G.deck.length && me.hand.length < 3) me.hand.push(G.deck.shift());
    me.hand.sort((a, b) => a.v - b.v);
  }
  const finished = () => G.finished || (G.finished = []);
  const isFinished = (i) => finished().includes(i);
  const placeLabel = (i) =>
    isFinished(i) ? " · " + (finished().indexOf(i) + 1) + " место" : "";
  function nextActive(i) {
    for (let n = 1; n <= G.players.length; n++) {
      const j = (i + n) % G.players.length;
      if (!isFinished(j)) return j;
    }
    return i;
  }
  function recordFinish(i) {
    const p = G.players[i];
    if (p.hand.length + p.open.length + p.closed.length || isFinished(i))
      return false;
    finished().push(i);
    G.msg = playerTitle(i) + " · " + finished().length + " место!";
    return true;
  }
  const gameOver = () => finished().length >= G.players.length - 1;
  function reduceOnline(player, a) {
    const reject = (message) => ({ ok: false, message });
    if (!a || typeof a !== "object") return reject("Некорректный ход");
    const me = G.players[player],
      zone = zn(me);
    let event = { actor: player, kind: a.kind, ids: [], cards: [] };
    let cards = [];
    if (a.kind === "timeout") {
      G.turn = nextActive(player);
      G.msg = playerTitle(player) + " · время вышло, ход пропущен.";
    } else if (a.kind === "take") {
      if (!G.pile.length) return reject("Стопка пуста");
      if (!canTakePile(me)) return reject("Есть чем ответить — сыграй карту!");
      event.count = G.pile.length;
      G.pile.forEach((c) => (c.nw = 1));
      me.hand.push(...G.pile);
      me.hand.sort((a, b) => a.v - b.v);
      G.pile = [];
      G.turn = nextActive(player);
      G.msg = playerTitle(player) + " взял стопку.";
    } else if (a.kind === "play" || a.kind === "blind") {
      const blind = a.kind === "blind",
        ids = blind ? [a.i] : a.idxs;
      if (blind ? zone !== "closed" : a.z !== zone || zone === "closed")
        return reject("Нельзя играть из этой стопки");
      if (
        !Array.isArray(ids) ||
        ids.length === 0 ||
        ids.length > 4 ||
        new Set(ids).size !== ids.length ||
        ids.some((i) => !Number.isInteger(i) || i < 0 || i >= me[zone].length)
      )
        return reject("Некорректные карты");
      cards = ids.map((i) => me[zone][i]);
      if (
        !blind &&
        cards.length < 4 &&
        me[zone].filter((c) => c.v === cards[0].v).length === 4
      )
        return reject("Сыграйте все карты одного достоинства вместе");
      if (!blind && !canGroup(cards))
        return reject("Так нельзя! Нужна карта повыше.");
      G.msg = "";
      event.ids = ids;
      event.zone = zone;
      event.cards = cards.map((c) => ({ ...c }));
      me.hand.forEach((c) => delete c.nw);
      me[zone] = me[zone].filter((_, i) => !ids.includes(i));
      if (blind && !canPlay(cards[0])) {
        event.kind = "take";
        event.count = G.pile.length + 1;
        G.pile.forEach((c) => (c.nw = 1));
        cards[0].nw = 1;
        me.hand.push(cards[0], ...G.pile);
        me.hand.sort((a, b) => a.v - b.v);
        G.pile = [];
        G.turn = nextActive(player);
        G.msg =
          "Карта вслепую не подошла. " + playerTitle(player) + " берёт стопку.";
      } else {
        cards.forEach((c) => (c.rot = Math.random() * 32 - 16));
        event.cards = cards.map((c) => ({ ...c }));
        const extra = getsExtraBurnTurn(cards, !G.pile.length);
        G.pile.push(...cards);
        refill(me);
        event.chmyr = isChmyr(G.pile.slice(-4));
        const burn = event.chmyr || cards[0].j || cards[0].v === 10;
        if (burn) {
          event.burn = true;
          event.burnPile = G.pile.slice(-6).map((c) => ({ ...c }));
          G.pile = [];
          event.extraTurn = extra;
          if (!extra) G.turn = nextActive(player);
          G.msg =
            (event.chmyr ? "Чмырь! Стопка бита!" : "Стопка бита!") +
            (extra ? " Ходи ещё раз." : " Ход переходит следующему.");
        } else {
          G.turn = nextActive(player);
          if (cards[0].v === 2) G.msg = "Двойка! Можно класть любую карту.";
        }
        if (recordFinish(player)) {
          event.place = finished().length;
          G.turn = nextActive(player);
          if (gameOver()) net.won = finished()[0];
        }
      }
    } else return reject("Неизвестный ход");
    G.sel = [];
    return { ok: true, event };
  }
  function chooseBotAction(player) {
    const me = G.players[player],
      zone = zn(me);
    if (zone === "closed")
      return me.closed.length
        ? { kind: "blind", i: Math.floor(Math.random() * me.closed.length) }
        : { kind: "take" };
    const ranks = new Map();
    me[zone].forEach((c, i) => {
      const a = ranks.get(c.v) || [];
      a.push(i);
      ranks.set(c.v, a);
    });
    const candidates = [];
    for (const ids of ranks.values()) {
      const idxs = ids.slice(0, 4),
        cards = idxs.map((i) => me[zone][i]);
      if (!canGroup(cards)) continue;
      const c = cards[0],
        burn =
          isChmyr(G.pile.slice(-3).concat(cards).slice(-4)) ||
          c.j ||
          c.v === 10,
        finishes =
          idxs.length === me[zone].length &&
          ((zone === "open" && !me.closed.length) ||
            (zone === "hand" &&
              !me.open.length &&
              !me.closed.length &&
              !G.deck.length));
      let score = c.v - idxs.length * 2.7;
      if (c.v === 2) score += 9;
      if (c.j) score += 6;
      if (burn) score -= G.pile.length >= 5 ? 12 : 2;

      if (finishes) score -= 90;
      candidates.push({ action: { kind: "play", z: zone, idxs }, score });
    }
    candidates.sort((a, b) => a.score - b.score);
    if (!candidates.length) return { kind: "take" };
    const best = candidates[0];
    if (best.score < -20 || candidates.length === 1) return best.action;
    const varied = G.deck.length ? 0.12 : 0.35;
    return Math.random() < varied
      ? candidates[Math.floor(Math.random() * candidates.length)].action
      : best.action;
  }

  function reset() {
    net.won = null;
    const d = [];
    for (let s = 0; s < 4; s++) for (let v = 2; v <= 14; v++) d.push({ v, s });
    d.push({ j: 1, v: 15 }, { j: 1, v: 15 });
    d.forEach((c, i) => (c.cid = i));
    for (let i = d.length - 1; i > 0; i--) {
      const k = require("node:crypto").randomInt(i + 1);
      [d[i], d[k]] = [d[k], d[i]];
    }
    G = {
      players: Array.from({ length: players }, (_, i) => ({
        bot: i >= humans,
        name:
          names[i] ||
          (i >= humans
            ? ["Лео", "Мира", "Ника", "Оскар", "Тео"][i]
            : "Игрок " + (i + 1)),
        hand: d.splice(0, 3).sort((a, b) => a.v - b.v),
        open: d.splice(0, 3),
        closed: d.splice(0, 3),
      })),
      deck: d,
      pile: [],
      finished: [],
      turn: 0,
      deadline: Date.now() + 120000,
      sel: [],
      msg: "",
    };
  }
  reset();
  return {
    get state() {
      return G;
    },
    get won() {
      return net.won;
    },
    reset,
    chooseBotAction,
    move(i, a) {
      if (net.won !== null || G.turn !== i)
        return { ok: false, message: "Сейчас не твой ход" };
      const r = reduceOnline(i, a);
      if (r.ok) G.deadline = net.won === null ? Date.now() + 120000 : 0;
      return r;
    },
    view(i) {
      return {
        ...G,
        deck: G.deck.map(() => null),
        players: G.players.map((p, j) => ({
          ...p,
          hand: i === j ? p.hand : p.hand.map(() => null),
          closed: p.closed.map(() => null),
        })),
        turnRemaining: Math.max(0, G.deadline - Date.now()),
      };
    },
  };
}
module.exports = { engine };
