(() => {
  'use strict';
  const DATA = window.TFT_DATA;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- language ----------
  const I = window.I18N, t = I.t;
  const ZH = () => I.lang === 'zh';
  const uN = u => (ZH() && u.zh) || u.name;                                   // unit
  const tN = n => (ZH() && TRAIT && TRAIT.get(n)?.zh) || n;                    // trait
  const aN = a => (ZH() && a.zh?.name) || a.name;                              // augment name
  const aD = a => (ZH() && a.zh?.desc) || a.desc;                              // augment text
  const NAME_ZH = new Map();                                                   // item English name -> Chinese
  let ITEM_ZH_LC = null;
  const iN = n => {                                                            // item
    if (!ZH()) return n;
    if (NAME_ZH.has(n)) return NAME_ZH.get(n);
    if (DATA.itemZh?.[n]) return DATA.itemZh[n];
    if (!ITEM_ZH_LC) ITEM_ZH_LC = new Map(Object.entries(DATA.itemZh || {}).map(([k, v]) => [k.toLowerCase(), v]));
    return ITEM_ZH_LC.get(String(n).toLowerCase()) || n;
  };
  const listJoin = a => a.join(ZH() ? '、' : ', ');
  // TFT Academy titles are English ("Ahri Alune"): swap in Chinese unit / trait names where they appear
  let TITLE_MAP = null;
  function titleText(s) {
    if (!ZH() || !s) return s;
    if (!TITLE_MAP) {
      const pairs = [];
      SET.units.forEach(u => { if (u.zh) pairs.push([u.name.replace(/\s*\(.*\)$/, ''), u.zh.replace(/（.*）$/, '')]); });
      SET.traits.forEach(tr => { if (tr.zh) pairs.push([tr.name, tr.zh]); });
      // augment names appear in "built around this augment" comp titles (e.g. "Lifeguard on Duty Renekton")
      SET.augments.forEach(a => { if (a.zh?.name && a.name.length >= 6 && !/\bI+\+*$|\+$/.test(a.name)) pairs.push([a.name, a.zh.name]); });
      pairs.sort((a, b) => b[0].length - a[0].length);
      TITLE_MAP = pairs.map(([en, zh]) => [new RegExp(`(^|[^A-Za-z'])${en.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?![A-Za-z])`, 'g'), zh]);
    }
    let out = s;
    for (const [re, zh] of TITLE_MAP) out = out.replace(re, (m, pre) => pre + zh);
    return out.replace(/(\p{Script=Han}) (?=\p{Script=Han})/gu, '$1·');
  }

  // ---------- state ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('tftcf:' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('tftcf:' + k, JSON.stringify(v)); } catch { /* ignore */ } },
  };
  let SET, UNIT, TRAIT, AUG;
  const state = {
    setId: store.get('set19', DATA.sets[0].id),
    units: new Set(), locked: new Set(), augs: new Set(),
    level: store.get('level', 8), unitQuery: '', traitFilter: null, augQuery: '', augTier: '0',
    unitSort: store.get('unitSort', 'name'), augSort: store.get('augSort', 'name'),
    view: store.get('view', 'finder'), tierFilter: 'all',
    offered: [], offerQuery: '',    // 2-1 augment choice
  };

  // ---------- set loading ----------
  function loadSet(id) {
    SET = DATA.sets.find(s => s.id === id) || DATA.sets[0];
    state.setId = SET.id;
    TITLE_MAP = null;
    UNIT = new Map(SET.units.map(u => [u.id, u]));
    TRAIT = new Map(SET.traits.map(t => [t.name, t]));
    AUG = new Map(SET.augments.map(a => [a.id, a]));
    for (const a of SET.augments) for (const al of a.alias || []) if (!AUG.has(al)) AUG.set(al, a);
    SET.units.forEach(u => { u.kind = classify(u); });
    const saved = store.get('picks:' + SET.id, {});
    state.units = new Set((saved.units || []).filter(x => UNIT.has(x)));
    state.locked = new Set((saved.locked || []).filter(x => state.units.has(x)));
    state.augs = new Set((saved.augs || []).filter(x => AUG.has(x)));
    state.traitFilter = null;
  }
  function save() {
    store.set('set19', state.setId);
    store.set('level', state.level);
    store.set('picks:' + state.setId, { units: [...state.units], locked: [...state.locked], augs: [...state.augs] });
  }

  // Role buckets: front (tanks / bruisers) vs carry; dmg type AD / AP
  // Handles both role styles: "ADCarry"/"APTank" (Set 17) and "Attack Marksman"/"Magic Tank" (Set 19).
  function classify(u) {
    const r = u.role || '';
    let front, carry;
    if (r) {
      front = /Tank|Fighter/.test(r);
      carry = /Carry|Caster|Specialist|Reaper|Marksman|Assassin/.test(r);
      if (/Fighter/.test(r) && u.cost >= 4) carry = true; // high-cost fighters usually carry
    } else {
      front = u.range <= 2; carry = u.range >= 3;
    }
    const dmg = /^(AP|Magic)/.test(r) ? 'AP' : /^(AD|Attack)/.test(r) ? 'AD' : '';
    const tank = /Tank/.test(r) || (!r && u.range <= 1);
    return { front, carry, dmg, tank, build: buildType(u, r, dmg) };
  }

  // ---------- items ----------
  // Best-in-slot order per playstyle; the first 3 available ones are recommended.
  const BUILDS = {
    adMarksman: ["Guinsoo's Rageblade", 'Infinity Edge', 'Last Whisper', 'Giant Slayer', 'Red Buff', "Kraken's Fury"],
    adCaster:   ['Spear of Shojin', 'Infinity Edge', 'Giant Slayer', 'Last Whisper', 'Hand Of Justice', 'Deathblade'],
    apCaster:   ['Jeweled Gauntlet', 'Spear of Shojin', "Archangel's Staff", "Rabadon's Deathcap", 'Blue Buff', 'Morellonomicon'],
    apMarksman: ["Guinsoo's Rageblade", 'Jeweled Gauntlet', "Nashor's Tooth", 'Void Staff', "Rabadon's Deathcap", 'Red Buff'],
    adFighter:  ['Bloodthirster', 'Infinity Edge', "Sterak's Gage", "Titan's Resolve", 'Hand Of Justice', 'Edge of Night'],
    apFighter:  ['Hextech Gunblade', 'Jeweled Gauntlet', "Titan's Resolve", 'Hand Of Justice', "Rabadon's Deathcap", 'Edge of Night'],
    adAssassin: ['Infinity Edge', 'Bloodthirster', 'Edge of Night', 'Deathblade', 'Hand Of Justice', "Sterak's Gage"],
    apAssassin: ['Jeweled Gauntlet', 'Hextech Gunblade', 'Edge of Night', "Rabadon's Deathcap", 'Hand Of Justice', 'Spear of Shojin'],
    apTank:     ["Warmog's Armor", 'Bramble Vest', "Dragon's Claw", 'Gargoyle Stoneplate', 'Ionic Spark', "Protector's Vow", 'Spirit Visage', 'Sunfire Cape'],
    adTank:     ["Warmog's Armor", 'Bramble Vest', "Dragon's Claw", "Titan's Resolve", 'Gargoyle Stoneplate', "Sterak's Gage", 'Steadfast Heart'],
    hybrid:     ['Spear of Shojin', 'Giant Slayer', 'Jeweled Gauntlet', 'Hand Of Justice', "Guinsoo's Rageblade", 'Infinity Edge'],
  };
  const BUILD_LABEL = {
    adMarksman: 'Attack-speed AD carry', adCaster: 'AD caster', apCaster: 'AP caster', apMarksman: 'Attack-speed AP carry',
    adFighter: 'AD bruiser', apFighter: 'AP bruiser', adAssassin: 'AD assassin', apAssassin: 'AP assassin',
    apTank: 'Tank', adTank: 'Tank', hybrid: 'Carry',
  };
  function buildType(u, r, dmg) {
    const ap = dmg === 'AP';
    if (/Tank/.test(r)) return ap ? 'apTank' : 'adTank';
    if (/Marksman|ADCarry/.test(r)) return ap ? 'apMarksman' : 'adMarksman';
    if (/Assassin|Reaper/.test(r)) return ap ? 'apAssassin' : 'adAssassin';
    if (/Fighter/.test(r)) return ap ? 'apFighter' : 'adFighter';
    if (/Caster|Specialist|Carry/.test(r)) return dmg === 'AD' ? 'adCaster' : 'apCaster';
    if (!r) return u.range >= 3 ? 'hybrid' : 'adTank';
    return 'hybrid';
  }
  DATA.items = DATA.items || {};
  const ITEM_LC = new Map();
  const itemIcon = name => {
    if (DATA.items[name]) return DATA.items[name];
    if (ITEM_LC.size !== Object.keys(DATA.items).length) { ITEM_LC.clear(); for (const [k, v] of Object.entries(DATA.items)) ITEM_LC.set(k.toLowerCase(), v); }
    return ITEM_LC.get(String(name).toLowerCase()) || '';
  };
  // completed item -> [component, component]; op.gg (live) wins over the Community Dragon fallback
  const RECIPE = new Map(Object.entries(DATA.recipes || {}));
  // top `n` items for a unit, skipping ones already given to another unit in the comp when possible.
  // Uses real builds from op.gg / TFT Academy when live data has them, else the role-based BUILDS list.
  function itemList(u) {
    const role = BUILDS[u.kind.build].filter(i => DATA.items[i]);
    return u.liveItems?.length ? [...new Set([...u.liveItems.slice(0, 8), ...role])] : role;
  }
  function itemsFor(u, n = 3, taken = new Set()) {
    const list = itemList(u);
    const fresh = list.filter(i => !taken.has(i));
    const pick = (fresh.length >= n ? fresh : list).slice(0, n);
    pick.forEach(i => taken.add(i));
    return pick;
  }
  // plan B: the next most-built items for this unit that are not already in its main build
  function planB(u, main, n = 3) {
    return itemList(u).filter(i => !main.includes(i)).slice(0, n);
  }
  // op.gg stats for an item on a unit: { pick, avg, top4, win, games } or null
  const itemStat = (u, name) => u?.itemStats?.get(name) || null;

  // ---------- live meta data (live.js, refreshed by tools/update.pl) ----------
  const LIVE = window.TFT_LIVE || null;
  const DD_ITEM = 'https://ddragon.leagueoflegends.com/cdn/16.23.1/img/tft-item/';
  const ITEM_KEY = {};    // "DA_SpearOfShojin" -> "Spear of Shojin"
  function itemName(key) {
    if (ITEM_KEY[key]) return ITEM_KEY[key];
    const name = key.replace(/^DA_/, '').replace(/\d+/g, '').replace(/_/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim();
    ITEM_KEY[key] = name;
    if (DATA.itemZhId?.[key]) NAME_ZH.set(name, DATA.itemZhId[key]);
    if (!DATA.items[name]) DATA.items[name] = DD_ITEM + key + '.png';
    return name;
  }
  const TIER_ORDER = ['OP', 'S', 'A', 'B', 'C', 'D', 'X'];   // op.gg uses "OP" above S for augments

  function applyLive() {
    if (!LIVE) return;
    const op = LIVE.opgg || {};
    for (const [k, v] of Object.entries(op.items || {})) {
      ITEM_KEY[k] = v.name;
      if (DATA.itemZhId?.[k]) NAME_ZH.set(v.name, DATA.itemZhId[k]);
      if (!DATA.items[v.name]) DATA.items[v.name] = v.icon || DD_ITEM + k + '.png';
      if (v.components?.length === 2) {
        RECIPE.set(v.name, v.components.map(c => c.name));
        v.components.forEach(c => {
          if (!itemIcon(c.name) && c.icon) DATA.items[c.name] = c.icon;
          if (DATA.itemZhId?.[c.key]) NAME_ZH.set(c.name, DATA.itemZhId[c.key]);
        });
      }
    }
    const set = DATA.sets.find(s => s.id === 'TFTSet' + LIVE.set);
    if (!set) return;
    const byId = new Map(set.units.map(u => [u.id, u]));
    // fresher unit info from op.gg (cost, range, ability text)
    for (const [id, info] of Object.entries(op.units || {})) {
      const u = byId.get(id); if (!u) continue;
      if (info.cost) u.cost = info.cost;
      if (info.range) u.range = info.range;
      if (info.ability && info.ability.name) u.ability = info.ability;
      if (info.abilityZh && info.abilityZh.name) u.abilityZh = info.abilityZh;
    }
    // per-unit stats (op.gg) and "contested" thresholds: top ~20% play rate = contested, bottom ~30% = open
    const us = (LIVE.unitStats || {}).units || {};
    for (const u of set.units) if (us[u.id]) u.stats = us[u.id];
    // unlock requirements { lvl, text, textZh } for unlockable units
    const ul = LIVE.unlocks || {};
    for (const u of set.units) if (ul[u.id]?.text || ul[u.id]?.textZh) u.unlock = ul[u.id];
    const picks = set.units.filter(u => u.stats && u.cost <= 5).map(u => u.stats.pick).sort((a, b) => a - b);
    if (picks.length) { set.pickHot = picks[Math.floor(picks.length * 0.8)]; set.pickCold = picks[Math.floor(picks.length * 0.3)]; }
    // augment op.gg tier + rarity (silver / gold / prismatic)
    const as = LIVE.augStats || {}, RAR = { silver: 1, gold: 2, prismatic: 3 };
    for (const a of set.augments) {
      const st = as[a.id] || (a.alias || []).map(x => as[x]).find(Boolean);
      if (!st) continue;
      if (st.op) a.op = st.op;
      if (st.rarity) a.tier = RAR[st.rarity];
    }
    // fresher trait breakpoints
    for (const t of set.traits) {
      const bp = (op.traitBp || {})[t.name];
      if (!bp || !bp.length || t.bp.length === 1) continue;
      const b = bp.filter(n => n <= 12);
      t.bp = b.map((n, i) => ({ n, s: i === 0 ? 1 : i === b.length - 1 ? (b.length >= 4 ? 5 : 4) : 3 }));
    }
    // per-unit item popularity: op.gg boards weighted by games, TFT Academy guides weighted flat
    const freq = new Map();
    const add = (id, keys, w) => keys.forEach(k => {
      if (/Emblem|Component/.test(k)) return;
      const n = itemName(k), m = freq.get(id) || new Map();
      m.set(n, (m.get(n) || 0) + w); freq.set(id, m);
    });
    for (const c of op.comps || []) for (const u of c.units) add(u.id, u.items, Math.log10((c.games || 0) + 10));
    for (const c of LIVE.academy || []) for (const u of c.units) add(u.id, u.items, 3);
    for (const [id, m] of freq) {
      const u = byId.get(id);
      if (u) u.liveItems = [...m.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
    }
    // op.gg per-unit item pick rates: the real "most built" order wins over the board-based guess
    const ui = (LIVE.unitStats || {}).items || {};
    for (const u of set.units) {
      const list = (ui[u.id] || []).filter(x => !/Emblem|Component|Radiant|Artifact|Ornn|Support/.test(x.key));
      if (!list.length) continue;
      u.itemStats = new Map(list.map(x => [itemName(x.key), x]));
      u.liveItems = [...new Set([...list.filter(x => x.pick >= 0.03).map(x => itemName(x.key)), ...(u.liveItems || [])])];
    }
    // radiant + artifact items: keep only those that place clearly better than the unit normally does
    // (at least 300 games, average placement 0.2+ better than the unit's own, and 4.3 or better)
    const sp = LIVE.special || {};
    for (const [k, v] of Object.entries(sp.info || {})) {
      ITEM_KEY[k] = v.name;
      if (DATA.itemZhId?.[k]) NAME_ZH.set(v.name, DATA.itemZhId[k]);
      if (!DATA.items[v.name]) DATA.items[v.name] = v.icon || DD_ITEM + k + '.png';
    }
    for (const u of set.units) {
      const list = (sp.units || {})[u.id] || [], base = u.stats?.avg ?? 4.5;
      const good = list.filter(x => x.games >= 300 && x.avg <= Math.min(4.3, base - 0.2)).sort((a, b) => a.avg - b.avg);
      if (good.length) u.special = good.map(x => ({ ...x, name: itemName(x.key), cat: sp.info?.[x.key]?.cat || (/Artifact/.test(x.key) ? 'artifact' : 'radiant') }));
    }
    // op.gg comps as cards of their own (used for augment-specific comps)
    set.opComps = (op.comps || []).map(c => {
      const units = c.units.filter(x => byId.has(x.id));
      const carry = units.find(x => x.role === 'carry') || units.find(x => x.items.length);
      const tank = units.find(x => x.role === 'tank');
      return {
        src: 'op', title: c.name, tier: c.tier, style: c.reroll ? 'Reroll' : `Fast ${c.level || 8}`, url: 'https://op.gg/tft/meta-trends/comps',
        main: carry?.id, tank: tank?.id, ids: units.map(x => x.id), op: c, req: c.req || [],
        unitItems: new Map(units.map(x => [x.id, x.items.filter(k => !/Emblem/.test(k)).map(itemName)])),
        augments: (c.req || []).filter(r => r.type === 'augment').map(r => r.key), flex: (c.flex || []).filter(id => byId.has(id)).map(id => ({ id, kind: 'op' })),
        early: [],
      };
    }).filter(c => c.ids.length >= 4);
    // TFT Academy comps, each matched to the op.gg comp it overlaps most
    set.meta = (LIVE.academy || []).map(c => {
      const units = c.units.filter(x => byId.has(x.id));
      const ids = units.map(x => x.id);
      return {
        title: c.title, tier: c.tier, style: c.style, difficulty: c.difficulty, url: c.url, main: c.main, tip: c.tip,
        augments: c.augments || [],
        flexRaw: c.flex || [],
        early: (c.early || []).filter(id => byId.has(id)),
        ids, stars: new Map(units.map(x => [x.id, x.stars])),
        pos: new Map(units.filter(x => Number.isInteger(x.pos)).map(x => [x.id, x.pos])),
        unitItems: new Map(units.map(x => [x.id, x.items.map(itemName)])),
        op: matchOp(ids, op.comps || []),
      };
    }).filter(c => c.ids.length >= 4);
    // flex units: TFT Academy level-up / late-game units, then op.gg's flex picks for the matching comp
    for (const c of set.meta) {
      const seen = new Set(c.ids), f = [];
      for (const x of c.flexRaw) if (byId.has(x.id) && !seen.has(x.id)) { seen.add(x.id); f.push({ id: x.id, kind: x.kind }); }
      for (const id of c.op?.flex || []) if (byId.has(id) && !seen.has(id)) { seen.add(id); f.push({ id, kind: 'op' }); }
      c.flex = f;
    }
    set.liveInfo = { academyUpdated: LIVE.academyUpdated, opggUpdated: LIVE.opggUpdated, patch: op.patch, games: op.games };
  }
  function matchOp(ids, comps) {
    const s = new Set(ids); let best = null, bestN = 0;
    for (const c of comps) {
      const n = c.units.filter(u => s.has(u.id)).length;
      if (n > bestN) { best = c; bestN = n; }
    }
    return best && bestN >= Math.max(4, Math.ceil(Math.min(ids.length, best.units.length) * 0.6)) ? best : null;
  }
  // main tank of a TFT Academy comp: op.gg's tank if it is on the board, else the best-itemized tank
  function metaTank(c) {
    const opTank = c.op?.units.find(u => u.role === 'tank' && c.ids.includes(u.id) && u.id !== c.main);
    if (opTank) return opTank.id;
    const tanks = c.ids.map(id => UNIT.get(id)).filter(u => u.id !== c.main && (u.kind.tank || u.kind.front));
    tanks.sort((a, b) => (c.unitItems.get(b.id) || []).length - (c.unitItems.get(a.id) || []).length
      || b.kind.tank - a.kind.tank || b.cost - a.cost);
    return tanks[0]?.id;
  }
  // augments to aim for: the guide's picks first, then trait augments (crowns, circlets…) for the comp's main traits
  function augmentsFor(mainTraits, guideIds = [], n = 6) {
    const out = [];
    const push = a => { if (a && !out.includes(a) && !state.augs.has(a.id)) out.push(a); };
    guideIds.forEach(id => push(AUG.get(id)));
    const trait = SET.augments.filter(a => a.traits.some(t => mainTraits.includes(t)))
      .sort((a, b) => mainTraits.indexOf(a.traits.find(t => mainTraits.includes(t))) - mainTraits.indexOf(b.traits.find(t => mainTraits.includes(t)))
        || /Crown|Circlet|Emblem|Crest/.test(b.name) - /Crown|Circlet|Emblem|Crest/.test(a.name));
    trait.forEach(push);
    return out.slice(0, n);
  }
  function closestMeta(ids) {
    if (!SET.meta) return null;
    const s = new Set(ids); let best = null, bestN = 0;
    for (const m of SET.meta) {
      const n = m.ids.filter(id => s.has(id)).length;
      if (n > bestN || (n === bestN && best && TIER_ORDER.indexOf(m.tier) < TIER_ORDER.indexOf(best.tier))) { best = m; bestN = n; }
    }
    return bestN >= 4 ? { meta: best, shared: bestN } : null;
  }
  // rank TFT Academy comps by how well they fit the current picks
  function rankMeta() {
    const fx = augEffects();
    const ctx = { emblems: new Map(), traitBoost: fx.traitBoost };
    const tierW = { S: 2.5, A: 1.8, B: 1.0, C: 0.4, D: 0, X: 0 };
    const augs = [...state.augs].map(id => AUG.get(id));
    return SET.meta.map(c => {
      const traits = activeTraits(c.ids, ctx);
      const hits = c.ids.filter(id => state.units.has(id));
      const augHits = augs.filter(a => a.traits.some(t => traits.find(x => x.name === t && x.idx >= 0)));
      let score = tierW[c.tier] ?? 0;
      for (const id of hits) score += 1.2 + UNIT.get(id).cost * 0.25 + (id === c.main ? 1.5 : 0);
      score += augHits.length * 2.5;
      // X-tier comps need a specific augment: only surface them when you took one that fits
      if (c.tier === 'X' && !augHits.length) score -= 3;
      if ([...state.locked].some(id => !c.ids.includes(id))) score -= 6;
      return { ...c, traits, hits, augHits, score };
    }).sort((a, b) => b.score - a.score);
  }
  // Comps you should play because of an augment you took. For each picked augment, strongest first:
  //  1. "requires": op.gg comps whose requirement badge is this augment, or TFT Academy comps titled after it
  //  2. "guide":    TFT Academy comps whose guide recommends this augment
  //  3. "trait":    for trait augments (crown, circlet, emblem…), comps whose main traits include that trait
  function augmentComps(augIds = [...state.augs]) {
    const out = [];
    const tierRank = c => { const i = TIER_ORDER.indexOf(c.tier); return i < 0 ? 9 : i; };
    const ctx0 = { emblems: new Map(), traitBoost: new Map() };
    for (const id of augIds) {
      const a = AUG.get(id); if (!a) continue;
      const ids = new Set([a.id, ...(a.alias || [])]);
      const nameRe = new RegExp(`\\b${a.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      const found = [];
      const add = (c, why) => {
        if (found.some(f => f.c === c || f.c.ids.filter(x => c.ids.includes(x)).length >= c.ids.length - 1)) return;
        found.push({ c, why });
      };
      for (const c of SET.meta || []) if (nameRe.test(c.title)) add(c, 'requires');
      for (const c of SET.opComps || []) if (c.req.some(r => ids.has(r.key))) add(c, 'requires');
      for (const c of (SET.meta || []).filter(c => c.augments.some(x => ids.has(x))).sort((x, y) => tierRank(x) - tierRank(y))) add(c, 'guide');
      if (a.traits.length) {
        const byTrait = (SET.meta || []).map(c => ({ c, main: activeTraits(c.ids, ctx0).filter(x => x.idx >= 0 && !x.unique).slice(0, 3).map(x => x.name) }))
          .filter(x => a.traits.some(t => x.main.includes(t))).sort((x, y) => tierRank(x.c) - tierRank(y.c));
        for (const x of byTrait) add(x.c, 'trait');
      }
      // "requires" first; then guide / trait comps by tier (being in the guide counts as half a tier)
      const rank = f => f.why === 'requires' ? -10 : tierRank(f.c) - (f.why === 'guide' ? 0.5 : 0);
      found.sort((x, y) => rank(x) - rank(y));
      if (found.length) out.push({ aug: a, comps: found.slice(0, 3) });
    }
    return out;
  }

  // ---------- 2-1 augment choice ----------
  // You are offered 3 augments at stage 2-1. For each one: op.gg's tier, the comps it opens, and how well
  // those comps fit the units you already hold. The highest score is marked as the pick; if its best comp
  // is not the comp you are on now, the card says to pivot.
  const OP_W = { OP: 5, S: 4, A: 3, B: 2, C: 1, D: 0 };
  const COMP_W = { S: 4, A: 3, B: 2, C: 1, D: 0, X: 2.5 };
  const WHY_W = { requires: 2, guide: 1, trait: 0.5 };
  function judgeAugments(augIds) {
    const current = SET.meta?.length && state.units.size ? rankMeta()[0] : null;
    const res = augIds.map(id => {
      const a = AUG.get(id);
      const comps = (augmentComps([id])[0]?.comps || []).map(({ c, why }) => {
        const fit = c.ids.filter(x => state.units.has(x)).length;
        return { c, why, fit, score: (COMP_W[c.tier] ?? 1) + WHY_W[why] + fit * 0.8 };
      }).sort((x, y) => y.score - x.score);
      // an augment only "points to" a comp if a comp is built around it or it carries a trait;
      // otherwise (gold, items, combat stats…) it fits any comp, even if some guides list it
      const directional = comps.some(x => x.why !== 'guide');
      const best = directional ? comps[0] : null;
      const score = (OP_W[a.op] ?? 1.5) + (best ? best.score : 2.5);   // generic augments: fit any comp
      let verdict;
      if (!best) verdict = t('Works with any comp — stay on your current plan.');
      else if (current && (best.c === current || best.c.title === current.title || best.c.ids.filter(x => current.ids.includes(x)).length >= 5)) verdict = t('Fits the comp you are already on.');
      else verdict = t('Pivot to {c}', { c: best.c.src === 'op' ? best.c.title : titleText(best.c.title) }) + (best.fit ? ' — ' + t('you already have {n} of its units', { n: best.fit }) : '');
      return { a, comps, best, score, verdict };
    });
    const top = Math.max(...res.map(r => r.score));
    res.forEach(r => { r.pick = r.score === top && res.length > 1; });
    return { res, current };
  }
  function renderAugView() {
    const el = $('#augView');
    const offered = state.offered.filter(id => AUG.has(id));
    const q = (state.offerQuery || '').trim().toLowerCase();
    const list = SET.augments.filter(a => !q || hit(q, a.name, a.zh?.name, a.desc, a.zh?.desc))
      .sort((x, y) => (TIER_ORDER.indexOf(x.op) + 99) % 99 - (TIER_ORDER.indexOf(y.op) + 99) % 99 || aN(x).localeCompare(aN(y))).slice(0, 60);
    const { res, current } = judgeAugments(offered);
    const compTile = ({ c, why, fit }) => {
      const main = UNIT.get(c.main) || UNIT.get(c.ids[0]);
      return `<button class="mtile" data-opencomp="${esc(c.title)}" data-src="${c.src || 'ta'}">
        ${tierBadge(c.tier, c.src === 'op' ? 'op.gg' : 'TFT Academy')}<img style="--cc:var(--c${Math.min(main.cost, 5)})" src="${esc(main.icon)}" alt="">
        <span><b>${esc(c.src === 'op' ? c.title : titleText(c.title))}</b><em>${t({ requires: 'Built around it', guide: 'In the guide', trait: 'Same trait' }[why])}${fit ? ' · ' + t('you have {n}', { n: fit }) : ''}</em></span></button>`;
    };
    el.innerHTML = `<div class="results-head"><h2>${t('2-1 augment choice')}</h2><span>${t('Add the 3 augments you are offered; your picked units are used to judge fit.')}</span></div>
      <div class="a21">
        <div class="panel a21pick">
          <input class="search" id="offerSearch" type="search" placeholder="${esc(t('Search augments…'))}" value="${esc(state.offerQuery || '')}">
          <div class="a21list">${list.map(a => `<button class="a21opt ${offered.includes(a.id) ? 'on' : ''}" data-offer="${a.id}" data-tip-aug="${a.id}">
            <img src="${esc(a.icon)}" alt="" loading="lazy"><span>${esc(aN(a))}</span>${a.op ? tierBadge(a.op, 'op.gg') : ''}</button>`).join('')}</div>
        </div>
        <div class="a21res">
          ${current ? `<p class="hint">${t('Your current plan')}: ${tierBadge(current.tier, 'TFT Academy')} <b>${esc(titleText(current.title))}</b></p>` : `<p class="hint">${t('Tip: pick your units in Comp Finder first so the advice knows your board.')}</p>`}
          ${offered.length ? res.map(r => `<article class="panel a21card ${r.pick ? 'pick' : ''}">
            ${r.pick ? `<div class="reason">★ ${t('Take this one')}</div>` : ''}
            <div class="a21head"><img src="${esc(r.a.icon)}" alt=""><div><h3>${esc(aN(r.a))}</h3>
              <div class="style">${r.a.tier ? t(['', 'Silver', 'Gold', 'Prismatic'][r.a.tier]) + ' · ' : ''}${r.a.op ? 'op.gg ' + tierBadge(r.a.op, 'op.gg') : ''}</div></div>
              <button class="x" data-unoffer="${r.a.id}" title="${esc(t('Remove'))}">✕</button></div>
            <p class="adesc2">${esc(aD(r.a))}</p>
            <p class="verdict">${esc(r.verdict)}</p>
            ${r.comps.length ? `<div class="mtiles">${r.comps.map(compTile).join('')}</div>` : ''}
            <button class="ghost takeaug" data-take="${r.a.id}">${t('I took this — show my comps →')}</button>
          </article>`).join('') : `<div class="panel empty"><strong>${t('Pick the augments you are offered')}</strong>${t('Choose up to 3 from the list to compare them.')}</div>`}
        </div>
      </div>`;
    const s = $('#offerSearch');
    s.addEventListener('input', e => { state.offerQuery = e.target.value; const pos = e.target.selectionStart; renderAugView(); const n = $('#offerSearch'); n.focus(); n.setSelectionRange(pos, pos); });
  }
  function findComp(title, src) {
    return (src === 'op' ? SET.opComps : SET.meta).find(c => c.title === title);
  }
  function ago(iso) {
    if (!iso) return t('unknown');
    const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    return m < 60 ? t('{n} min ago', { n: m }) : m < 48 * 60 ? t('{n} h ago', { n: Math.round(m / 60) }) : t('{n} days ago', { n: Math.round(m / 1440) });
  }

  // ---------- augment interpretation ----------
  function augEffects() {
    const traitBoost = new Map(); // trait -> weight multiplier bonus
    const emblems = new Map();    // trait -> extra count
    const bias = { AD: 0, AP: 0, front: 0, carry: 0, low: 0, high: 0 };
    const notes = [];
    for (const id of state.augs) {
      const a = AUG.get(id); if (!a) continue;
      const text = (a.name + ' ' + a.desc).toLowerCase();
      for (const t of a.traits) {
        traitBoost.set(t, (traitBoost.get(t) || 0) + 1);
        if (/emblem|crest|crown|circlet|\+1 /.test(text)) emblems.set(t, (emblems.get(t) || 0) + 1);
      }
      if (/attack damage|attack speed|critical|crit /.test(text)) bias.AD += 1;
      if (/ability power|mana|\bap\b/.test(text)) bias.AP += 1;
      if (/health|armor|magic resist|shield|durability|frontline|tank/.test(text)) bias.front += 1;
      if (/1-cost|2-cost|one-cost|two-cost|3-star|three star|reroll|lesser champion duplicator/.test(text)) bias.low += 1;
      if (/\bxp\b|level|4-cost|5-cost|five-cost|four-cost/.test(text)) bias.high += 1;
    }
    return { traitBoost, emblems, bias, notes };
  }

  // ---------- scoring ----------
  const STYLE_VAL = { 1: 1, 2: 1.6, 3: 2.4, 4: 3.6, 5: 5, 6: 5 };
  // index = unit cost (7 = special unlockable units)
  const COST_VAL = {
    6: [0, 1.3, 1.6, 1.7, 0.9, 0.2, 0, 0],    // early game (levels 5-6)
    7: [0, 1.0, 1.5, 2.1, 2.2, 1.2, 0, 0.4],
    8: [0, 0.7, 1.2, 1.9, 2.9, 2.4, 0, 1.6],
    9: [0, 0.4, 0.9, 1.5, 3.0, 3.6, 0, 3.0],
  };

  function traitTier(name, count) {
    const t = TRAIT.get(name); if (!t) return { idx: -1, style: 0 };
    let idx = -1;
    t.bp.forEach((b, i) => { if (count >= b.n) idx = i; });
    return { idx, style: idx >= 0 ? t.bp[idx].s : 0, next: t.bp[idx + 1]?.n, cur: idx >= 0 ? t.bp[idx].n : 0 };
  }

  function countTraits(ids, ctx) {
    const counts = new Map(ctx.emblems);
    for (const id of ids) for (const t of UNIT.get(id).traits) counts.set(t, (counts.get(t) || 0) + 1);
    return counts;
  }

  function scoreBoard(ids, ctx) {
    const counts = countTraits(ids, ctx);
    let s = 0;
    for (const [name, c] of counts) {
      const t = TRAIT.get(name); if (!t) continue;
      const unique = t.bp.length === 1 && t.bp[0].n === 1;
      const { idx, style, next } = traitTier(name, c);
      let w = 1 + (ctx.traitBoost.get(name) || 0) * 1.4 + (ctx.anchor === name ? 2.5 : 0);
      if (idx >= 0) s += (unique ? 0.5 : STYLE_VAL[style] || 1) * w;
      if (next && next - c === 1 && !unique) s += 0.25 * w; // one away from next breakpoint
      if (idx < 0 && !unique) s -= 0.15 * c; // dead trait
    }
    let front = 0, carry = 0;
    const cv = COST_VAL[ctx.level];
    for (const id of ids) {
      const u = UNIT.get(id), k = u.kind;
      let v = cv[u.cost];
      if (ctx.bias.low && u.cost <= 3) v += 0.3 * ctx.bias.low;
      if (ctx.bias.high && u.cost >= 4) v += 0.3 * ctx.bias.high;
      if (k.dmg && ctx.bias[k.dmg] && k.carry) v += 0.6 * ctx.bias[k.dmg];
      if (ctx.bias.front && k.front) v += 0.3 * ctx.bias.front;
      if (ctx.have.has(id)) v += 3.2;
      if (ctx.prefer?.has(id)) v += 1.2;    // early boards: units that stay in the final comp
      s += v;
      if (k.front) front++;
      if (k.carry) carry++;
    }
    const half = ids.length / 2;
    if (ids.length >= 5) {
      if (front < Math.min(3, half)) s -= (Math.min(3, half) - front) * 2.2;
      if (carry < 2) s -= (2 - carry) * 2.2;
      if (front > ids.length - 2) s -= 1.5;
    }
    return s;
  }

  function beam(ctx, seedIds, size, width = 28, pool = SET.units.map(u => u.id)) {
    let beams = [{ ids: seedIds.slice(), score: scoreBoard(seedIds, ctx) }];
    while (beams[0].ids.length < size) {
      const next = new Map();
      for (const b of beams) {
        const inB = new Set(b.ids);
        for (const id of pool) {
          if (inB.has(id)) continue;
          const ids = [...b.ids, id];
          const key = ids.slice().sort().join('|');
          if (next.has(key)) continue;
          next.set(key, { ids, score: scoreBoard(ids, ctx) });
        }
      }
      beams = [...next.values()].sort((a, b) => b.score - a.score).slice(0, width);
      if (!beams.length) break;
    }
    return beams;
  }

  function recommend() {
    const level = state.level;
    const fx = augEffects();
    const have = new Set(state.units);
    const base = { ...fx, level, have, anchor: null };
    const locked = [...state.locked].slice(0, level);

    // search every real trait as a direction; picked units still pull each search toward them
    const anchors = SET.traits.filter(t => !(t.bp.length === 1 && t.bp[0].n === 1)).map(t => t.name);
    anchors.push(null);

    const all = [];
    for (const anchor of anchors) {
      const ctx = { ...base, anchor };
      for (const b of beam(ctx, locked, level).slice(0, 3)) all.push({ ids: b.ids, anchor });
    }
    // rescore without anchor bonus so comps compete fairly, then dedupe
    const neutral = { ...base, anchor: null };
    all.forEach(c => { c.score = scoreBoard(c.ids, neutral); });
    all.sort((a, b) => b.score - a.score);
    const picked = [];
    for (const c of all) {
      // two comps are "the same" if they share most of the units you did NOT already pick
      const free = c.ids.filter(x => !have.has(x));
      const s = new Set(free);
      const limit = Math.max(2, Math.ceil(free.length * 0.75));
      if (picked.some(p => p.ids.filter(x => s.has(x)).length >= limit)) continue;
      Object.assign(c, compNames(c.ids, base));
      picked.push(c);
      if (picked.length >= 8) break;
    }
    const top = picked[0]?.score || 1;
    picked.forEach(c => { c.detail = explain(c, base, top); });
    return { comps: picked, ctx: base };
  }

  function activeTraits(ids, ctx) {
    const counts = countTraits(ids, ctx);
    const list = [];
    for (const [name, c] of counts) {
      const t = TRAIT.get(name); if (!t) continue;
      const tier = traitTier(name, c);
      const unique = t.bp.length === 1 && t.bp[0].n === 1;
      list.push({ name, count: c, ...tier, unique, val: tier.idx >= 0 ? (unique ? 0.5 : STYLE_VAL[tier.style]) * (1 + (ctx.traitBoost.get(name) || 0)) : 0 });
    }
    list.sort((a, b) => (b.idx >= 0) - (a.idx >= 0) || b.val - a.val || b.count - a.count);
    return list;
  }

  function compNames(ids, ctx) {
    const traits = activeTraits(ids, ctx);
    const main = traits.filter(t => t.idx >= 0 && !t.unique).slice(0, 2).map(t => t.name);
    // carry = damage unit that is in the comp's main traits, prefers units you already have, then cost
    const carryScore = u => u.cost + 1.5 * u.traits.filter(t => main.includes(t)).length + (ctx.have.has(u.id) ? 2.5 : 0);
    const carries = ids.map(id => UNIT.get(id)).filter(u => u.kind.carry)
      .sort((a, b) => carryScore(b) - carryScore(a));
    const carry = carries[0] || ids.map(id => UNIT.get(id)).sort((a, b) => b.cost - a.cost)[0];
    const units = ids.map(id => UNIT.get(id));
    const tanks = units.filter(u => u.kind.tank && u.id !== carry.id).sort((a, b) => b.cost - a.cost);
    const tank = tanks[0] || units.filter(u => u.kind.front && u.id !== carry.id).sort((a, b) => b.cost - a.cost)[0];
    const second = carries.find(u => u.id !== carry.id && (!tank || u.id !== tank.id));
    const title = (main.map(tN).join(' ') || I.style('Flex')) + ' · ' + uN(carry);
    // item holders: main carry, secondary carry, main tank
    const taken = new Set();
    const items = [[carry, 'Main carry'], [second, 'Second carry'], [tank, 'Tank']]
      .filter(([u]) => u)
      .map(([u, role]) => ({ unit: u, role, items: itemsFor(u, 3, taken) }));
    return { title, traits, carry, tank, second, items, mainTraits: main };
  }

  // Early game board (level 6, before level 7) that leads into a final comp: 1-3 cost units
  // (plus 4-costs you already hold), weighted toward the final comp's main traits and units,
  // and toward units you picked.
  function earlyBoard(finalIds, mainTraits, size = 6) {
    const pool = SET.units.filter(u => u.cost <= 3 || (u.cost === 4 && state.units.has(u.id))).map(u => u.id);
    const finalSet = new Set(finalIds);
    const ctx = {
      level: 6, anchor: null, emblems: new Map(), bias: {},
      traitBoost: new Map(mainTraits.map(x => [x, 1.2])),
      have: new Set([...state.units].filter(id => pool.includes(id))),
      prefer: new Set(finalIds.filter(id => pool.includes(id))),
    };
    // start from your picked cheap units that fit the final comp's traits (or are in it)
    const seed = [...ctx.have].filter(id => finalSet.has(id) || UNIT.get(id).traits.some(x => mainTraits.includes(x))).slice(0, 3);
    const best = beam(ctx, seed, size, 16, pool)[0];
    return best ? best.ids.map(id => UNIT.get(id)) : [];
  }

  function explain(c, ctx, topScore) {
    const units = c.ids.map(id => UNIT.get(id));
    const haveIn = units.filter(u => ctx.have.has(u.id));
    const why = [];
    if (ctx.have.size) why.push(t('Uses {n} of your {m} picked unit{s}{list}.', { n: haveIn.length, m: ctx.have.size,
      s: ctx.have.size > 1 ? 's' : '', list: haveIn.length ? (ZH() ? '：' : ': ') + listJoin(haveIn.map(uN)) : '' }));
    const augHits = [...state.augs].map(id => AUG.get(id)).filter(a => a.traits.some(tr => c.traits.find(x => x.name === tr && x.idx >= 0)));
    if (augHits.length) why.push(t('Activates your augment{s}: {list}.', { s: augHits.length > 1 ? 's' : '', list: listJoin(augHits.map(aN)) }));
    const big = c.traits.filter(x => x.idx >= 0 && !x.unique && x.idx === TRAIT.get(x.name).bp.length - 1);
    if (big.length) why.push(t('Max breakpoint on {list}.', { list: listJoin(big.map(x => tN(x.name))) }));
    const almost = c.traits.filter(x => x.next && x.next - x.count === 1 && !x.unique).slice(0, 3);
    if (almost.length) why.push(t('One unit or emblem away from: {list}.', { list: listJoin(almost.map(x => `${tN(x.name)} ${x.next}`)) }));
    const avg = units.reduce((s, u) => s + u.cost, 0) / units.length;
    const carryCost = c.carry.cost, cu = uN(c.carry);
    let style;
    if (carryCost <= 2) style = t('Reroll at level {lvl} for a 3★ {u}, then level up.', { lvl: carryCost === 1 ? 5 : 6, u: cu });
    else if (carryCost === 3) style = t('Slow roll at level 7 for a 3★ {u}.', { u: cu });
    else if (carryCost === 4) style = t('Fast 8: push levels and roll for 2★ {u}.', { u: cu });
    else if (carryCost >= 7) style = t('Unlock {u} and build around it at level 9.', { u: cu });
    else style = t('Fast 9 / econ: stabilise, then hit level 9 for {u}.', { u: cu });
    const early = earlyBoard(c.ids, c.mainTraits);
    const fit = Math.max(8, Math.min(100, Math.round((c.score / topScore) * 100)));
    return { why, style, early, fit, avg: avg.toFixed(1) };
  }

  // ---------- rendering ----------
  const img = (src, alt, cls = '') => src ? `<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:${JSON.stringify(String(alt).slice(0, 2))}}))">` : `<span>${esc(String(alt).slice(0, 2))}</span>`;

  function renderSetSelect() {
    const label = s => ZH() ? s.label.replace(/^Set (\d+)/, 'S$1').replace(/\(Ranked\)/, '（排位）') : s.label;
    $('#setSelect').innerHTML = DATA.sets.map(s => `<option value="${s.id}" ${s.id === state.setId ? 'selected' : ''}>${esc(label(s))}</option>`).join('');
    $('#patch').textContent = DATA.version ? t('Patch {v}', { v: DATA.version }) : '';
    const p2 = $('#patch2'); if (p2) p2.textContent = DATA.version || '?';
  }

  // fixed page text marked with data-i18n / data-i18n-ph / data-i18n-title
  const FOOT_EN = $('#foot').innerHTML;
  function renderStatic() {
    document.documentElement.lang = ZH() ? 'zh-CN' : 'en';
    $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    $$('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
    $$('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
    $$('#levelSeg button').forEach(b => { b.textContent = t('Lvl {n}', { n: b.dataset.level }); });
    $('#unitSort').value = state.unitSort; $('#augSort').value = state.augSort;
    $('#foot').innerHTML = ZH() ? t('footer') : FOOT_EN;
    $('#langBtn').textContent = ZH() ? 'English' : '中文';
    $('#pickerToggle').textContent = $('.picker').classList.contains('collapsed') ? t('Show ▾') : t('Hide ▴');
    document.title = ZH() ? 'TFT 阵容推荐' : 'TFT Comp Finder';
    renderSetSelect();
  }

  function renderTraitFilter() {
    const traits = SET.traits.filter(x => !(x.bp.length === 1 && x.bp[0].n === 1));
    $('#traitFilter').innerHTML = traits.map(x =>
      `<button class="chip ${state.traitFilter === x.name ? 'on' : ''}" data-trait="${esc(x.name)}">${x.icon ? `<img src="${esc(x.icon)}" alt="">` : ''}${esc(tN(x.name))}</button>`).join('');
    // folded "Filter by trait" summary shows the active filter
    $('#traitFoldLabel').innerHTML = esc(t('Filter by trait')) + (state.traitFilter ? ` · <b>${esc(tN(state.traitFilter))}</b>` : '');
  }
  // cost groups the user folded in the picker (kept while the page is open)
  const COST_CLOSED = new Set();
  document.addEventListener('toggle', e => {
    const d = e.target;
    if (d instanceof HTMLDetailsElement && d.dataset.cost) d.open ? COST_CLOSED.delete(d.dataset.cost) : COST_CLOSED.add(d.dataset.cost);
  }, true);

  // search matches English and Chinese names
  const hit = (q, ...vals) => vals.some(v => v && String(v).toLowerCase().includes(q));
  // "4.37 · 28%" under a unit: average placement (green = strong, red = weak) and play rate (red = contested)
  function statLine(u) {
    const s = u.stats; if (!s) return '';
    const avgCls = s.avg <= 4.25 ? 'good' : s.avg >= 4.6 ? 'bad' : '';
    const pickCls = SET.pickHot != null && s.pick >= SET.pickHot ? 'hot' : SET.pickCold != null && s.pick <= SET.pickCold ? 'cold' : '';
    return `<span class="ustat"><b class="${avgCls}">${s.avg.toFixed(2)}</b><i class="${pickCls}">${pct(s.pick)}</i></span>`;
  }
  const UNIT_SORT = {
    name: (a, b) => uN(a).localeCompare(uN(b)),
    avg: (a, b) => (a.stats?.avg ?? 9) - (b.stats?.avg ?? 9),
    pick: (a, b) => (a.stats?.pick ?? 1) - (b.stats?.pick ?? 1),
    popular: (a, b) => (b.stats?.pick ?? 0) - (a.stats?.pick ?? 0),
  };
  function renderUnits() {
    const q = state.unitQuery.trim().toLowerCase();
    const list = SET.units.filter(u =>
      (!state.traitFilter || u.traits.includes(state.traitFilter)) &&
      (!q || hit(q, u.name, u.zh) || u.traits.some(x => hit(q, x, TRAIT.get(x)?.zh))));
    const hasStats = SET.units.some(u => u.stats);
    $('#unitTools').classList.toggle('hidden', !hasStats);
    let html = '';
    for (let cost = 1; cost <= 7; cost++) {
      const g = list.filter(u => u.cost === cost).sort(UNIT_SORT[state.unitSort] || UNIT_SORT.name);
      if (!g.length) continue;
      const picked = g.filter(u => state.units.has(u.id)).length;
      html += `<details class="cost-group" data-cost="${cost}" ${COST_CLOSED.has(String(cost)) ? '' : 'open'}><summary class="cost-label">${t('{n}-cost', { n: cost })} <span>(${g.length}${picked ? ` · ✓${picked}` : ''})</span></summary><div class="unit-grid">` +
        g.map(u => `<button class="unit cost-${u.cost} ${state.units.has(u.id) ? 'sel' : ''}" data-unit="${u.id}" data-tip-unit="${u.id}">
          <div class="portrait">${img(u.icon, uN(u))}${lockMark(u)}</div><span class="uname">${esc(uN(u))}</span>${statLine(u)}</button>`).join('') +
        `</div></details>`;
    }
    $('#unitGrid').innerHTML = html || `<p class="hint">${t('No units match.')}</p>`;
  }

  function renderAugs() {
    const q = state.augQuery.trim().toLowerCase();
    const list = SET.augments.filter(a =>
      (state.augTier === '0' || (state.augTier === 'trait' ? a.traits.length : String(a.tier) === state.augTier)) &&
      (!q || hit(q, a.name, a.desc, a.zh?.name, a.zh?.desc)));
    // picked first, then by the chosen sort (op.gg tier S → D, or name)
    const opRank = a => a.op ? TIER_ORDER.indexOf(a.op) : 9;
    $('#augTools').classList.toggle('hidden', !SET.augments.some(a => a.op));
    list.sort((a, b) => state.augs.has(b.id) - state.augs.has(a.id)
      || (state.augSort === 'op' ? opRank(a) - opRank(b) : 0) || aN(a).localeCompare(aN(b)));
    $('#augList').innerHTML = list.map(a => `<button class="aug ${state.augs.has(a.id) ? 'sel' : ''}" data-aug="${a.id}" data-tip-aug="${a.id}">
        ${img(a.icon, aN(a))}
        <div class="abody"><div class="aname">${esc(aN(a))} ${a.tier ? `<span class="tier tier-${a.tier}">${t(['', 'SILVER', 'GOLD', 'PRISM'][a.tier])}</span>` : ''}
        ${a.traits.map(x => `<span class="ttag">${esc(tN(x))}</span>`).join('')}</div>
        <div class="adesc">${esc(aD(a))}</div></div>${augOp(a)}</button>`).join('') || `<p class="hint">${t('No augments match.')}</p>`;
  }

  function renderTray() {
    const parts = [];
    for (const id of state.units) {
      const u = UNIT.get(id);
      parts.push(`<span class="pick cost-${u.cost} ${state.locked.has(id) ? 'locked' : ''}" style="--cc:var(--c${u.cost})" data-tip-unit="${id}">
        ${img(u.icon, uN(u))}${esc(uN(u))}
        <button class="lock" data-lock="${id}" title="${esc(t('Force into every comp'))}">🔒</button>
        <button class="x" data-unpick="${id}" title="${esc(t('Remove'))}">✕</button></span>`);
    }
    for (const id of state.augs) {
      const a = AUG.get(id);
      parts.push(`<span class="pick" data-tip-aug="${id}">${img(a.icon, aN(a))}${esc(aN(a))}
        <button class="x" data-unaug="${id}" title="${esc(t('Remove'))}">✕</button></span>`);
    }
    $('#pickTray').innerHTML = parts.join('');
    $$('#levelSeg button').forEach(b => b.classList.toggle('on', +b.dataset.level === state.level));
  }

  function traitChip(x) {
    const tr = TRAIT.get(x.name);
    const cls = x.idx < 0 ? 't-none' : x.unique ? 't-gold' : ({ 1: 't-bronze', 2: 't-silver', 3: 't-silver', 4: 't-gold', 5: 't-prism', 6: 't-prism' }[x.style] || 't-bronze');
    const bps = x.unique ? '' : `<span class="bp">${tr.bp.map(b => b.n === x.cur ? `<em>${b.n}</em>` : b.n).join(' / ')}</span>`;
    return `<span class="trait ${cls}" data-tip-trait="${esc(x.name)}"><span class="hex">${tr.icon ? `<img src="${esc(tr.icon)}" alt="">` : ''}</span><b>${x.count}</b> ${esc(tN(x.name))} ${bps}</span>`;
  }

  // Item chip: icon, name and how often this unit builds it (op.gg). The components are not shown here
  // any more; click (or hover) the item to see them in the info popup. `u` = the unit holding it.
  function itemChip(name, u, small = false) {
    const src = itemIcon(name), st = itemStat(u, name);
    const avgCls = st ? (st.avg <= 4.1 ? 'good' : st.avg >= 4.5 ? 'bad' : '') : '';
    return `<span class="item ${small ? 'small' : ''}" data-tip-item="${esc(name)}"${u ? ` data-tip-for="${u.id}"` : ''} role="button" tabindex="0">` +
      `${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ''}<span class="iname">${esc(iN(name))}</span>` +
      (st ? `<span class="ipick" title="${esc(t('Built on {p} of {u} games · avg place {a}', { p: pct(st.pick), u: uN(u), a: st.avg.toFixed(2) }))}">${pct(st.pick)}<b class="${avgCls}">${st.avg.toFixed(2)}</b></span>` : '') +
      `</span>`;
  }
  // ---------- positioning ----------
  // Board hexes 0-27, 7 per row: row 0 = front row (enemy side), row 3 = back row (TFT Academy's numbering).
  // Auto layout for comps without a guide: main tank front-center, other frontliners around it,
  // main carry in a back corner, other ranged units on the back row, the rest in the middle rows.
  function autoPositions(ids, carryId, tankId) {
    const pos = new Map(), used = new Set();
    const units = ids.map(id => UNIT.get(id));
    const isFront = u => u.kind.tank || (u.kind.front && !u.kind.carry) || (u.range && u.range <= 1);
    const place = (u, order) => { const p = order.find(x => !used.has(x)); if (p != null) { pos.set(u.id, p); used.add(p); } };
    const FRONT = [3, 2, 4, 1, 5, 0, 6], BACK = [27, 21, 26, 22, 25, 23, 24], MID_F = [10, 9, 11, 8, 12, 7, 13], MID_B = [17, 16, 18, 15, 19, 14, 20];
    const tank = units.find(u => u.id === tankId), carry = units.find(u => u.id === carryId);
    if (tank) place(tank, FRONT);
    if (carry) place(carry, BACK);
    const rest = units.filter(u => u !== tank && u !== carry).sort((a, b) => b.cost - a.cost);
    for (const u of rest.filter(isFront)) place(u, [...FRONT, ...MID_F, ...MID_B, ...BACK]);
    for (const u of rest.filter(u => !isFront(u))) place(u, u.kind.carry ? [...BACK, ...MID_B, ...MID_F, ...FRONT] : [...MID_B, ...BACK, ...MID_F, ...FRONT]);
    return pos;
  }
  function boardHtml(ids, pos, carryId, tankId, auto) {
    const at = new Map([...pos.entries()].map(([id, p]) => [p, UNIT.get(id)]));
    const rows = [0, 1, 2, 3].map(r => `<div class="hexrow ${r % 2 ? 'odd' : ''}">${[0, 1, 2, 3, 4, 5, 6].map(cIdx => {
      const u = at.get(r * 7 + cIdx);
      if (!u) return '<span class="bhex"></span>';
      const tag = u.id === carryId ? `<i class="hc">${t('C')}</i>` : u.id === tankId ? `<i class="ht">${t('T')}</i>` : '';
      return `<span class="bhex on cost-${Math.min(u.cost, 5)}" data-tip-unit="${u.id}" title="${esc(uN(u))}"><img src="${esc(u.icon)}" alt="${esc(uN(u))}" loading="lazy">${tag}</span>`;
    }).join('')}</div>`).join('');
    return `<div class="hexboard"><div class="hexlabel">▲ ${t('Front (enemy side)')}</div>${rows}<div class="hexlabel">▼ ${t('Back')}</div></div>` +
      `<p class="hint">${auto ? t('Suggested layout: tank front-center, carry in a back corner. Adjust for the enemy board.') : t('Positioning from the TFT Academy guide.')}</p>`;
  }

  // radiant / artifact chip: win rate + average placement on this unit (op.gg)
  function specialChip(x, u) {
    return `<span class="item special ${x.cat}" data-tip-item="${esc(x.name)}" data-tip-for="${u.id}" data-tip-special="1" role="button" tabindex="0">` +
      `<img src="${esc(itemIcon(x.name))}" alt="" loading="lazy"><span class="iname">${esc(iN(x.name))}</span>` +
      `<span class="ipick">${t('win')} ${pct(x.win)}<b class="good">${x.avg.toFixed(2)}</b></span></span>`;
  }
  // One unit's items as a self-contained block: who holds them, then Core / Plan B / Radiant-Artifact rows
  function holderBlock(u, main, roleLabel) {
    const b = planB(u, main);
    const sp = (u.special || []).slice(0, 3);
    const row = (label, html, cls = '') => `<div class="hrow ${cls}"><span class="hlab">${label}</span><div class="hitems">${html}</div></div>`;
    return `<div class="holder2">
      <div class="hwho" data-tip-unit="${u.id}"><img style="--cc:var(--c${Math.min(u.cost, 5)})" src="${esc(u.icon)}" alt=""><b>${esc(uN(u))}</b><span>${esc(roleLabel)}</span></div>
      ${row(t('Core'), main.map(n => itemChip(n, u)).join(''))}
      ${b.length ? row(t('Plan B'), b.map(n => itemChip(n, u, true)).join(''), 'pb') : ''}
      ${sp.length ? row(t('Radiant / Artifact'), sp.map(x => specialChip(x, u)).join(''), 'sp') : ''}
    </div>`;
  }
  // op.gg's tier for an augment, shown beside it
  const augOp = a => a.op ? `<span class="augop" title="${esc(t('op.gg augment tier {t}', { t: a.op }))}"><small>op.gg</small>${tierBadge(a.op, 'op.gg')}</span>` : '';
  // Collapsible card section: starts closed so cards stay compact; click the heading to open it,
  // click again to close. Each card's sections open and close on their own.
  function section(key, title, body, cls = '', open = false) {
    return `<details class="sec ${cls}" data-sec="${key}" ${open ? 'open' : ''}><summary class="itemhead">${title}</summary>${body}</details>`;
  }

  function augRow(augs, label) {
    if (!augs.length) return '';
    return section('augs', esc(t(label)), `<div class="augs">${augs.map(a =>
      `<span class="augchip" data-tip-aug="${esc(a.id)}"><img src="${esc(a.icon)}" alt="" loading="lazy">${esc(aN(a))}${a.op ? tierBadge(a.op, 'op.gg') : ''}</span>`).join('')}</div>`, 'augrow');
  }
  // early game board (before level 7): small portraits + the traits it activates
  function earlyRow(units, source) {
    if (!units.length) return '';
    const traits = activeTraits(units.map(u => u.id), { emblems: new Map(), traitBoost: new Map() })
      .filter(x => x.idx >= 0 && !x.unique);
    const sorted = units.slice().sort((a, b) => a.cost - b.cost || uN(a).localeCompare(uN(b)));
    return section('early', `${t('Early game (before level 7)')}${source ? ` · <span>${esc(source)}</span>` : ''}`,
      `<div class="earlyb">${sorted.map(u => `<span class="eu ${state.units.has(u.id) ? 'have' : ''}" data-tip-unit="${u.id}">
        <img style="--cc:var(--c${Math.min(u.cost, 5)})" src="${esc(u.icon)}" alt="" loading="lazy">${lockMark(u)}<span>${esc(uN(u))}</span></span>`).join('')}</div>
      ${traits.length ? `<div class="etraits">${traits.map(x => `<span>${x.count} ${esc(tN(x.name))}</span>`).join('')}</div>` : ''}`, 'earlyrow');
  }
  // flex units row: [{ u, kind }] where kind = level | cap | op | trait (note = shared traits)
  const FLEX_LABEL = { level: 'Add on level up', cap: 'Late game', op: 'op.gg flex' };
  function flexRow(list) {
    if (!list.length) return '';
    return section('flex', t('Flex units'), `<div class="flexus">${list.map(({ u, kind, note }) => `
      <span class="flexu" data-tip-unit="${u.id}"><img style="--cc:var(--c${Math.min(u.cost, 5)})" src="${esc(u.icon)}" alt="" loading="lazy">
        <span><b>${lockMark(u)}${esc(uN(u))}</b><em>${esc(note || t(FLEX_LABEL[kind] || ''))}</em></span>${statLine(u)}</span>`).join('')}</div>`, 'flexrow');
  }

  // ---------- unlockable units ----------
  const unlockText = u => (u.unlock && ((ZH() && u.unlock.textZh) || u.unlock.text)) || '';
  const unlockLvl = u => u.unlock?.lvl ? t('Level {n}+', { n: u.unlock.lvl }) : '';
  // small lock icon on unlockable units
  const lockMark = u => u.unlock ? `<span class="lockmark" title="${esc(t('Unlockable') + ': ' + unlockText(u))}">🔒</span>` : '';
  // "How to unlock" section for the unlockable units in a comp (board + flex)
  function unlockRow(units) {
    const list = [...new Map(units.filter(u => u && u.unlock).map(u => [u.id, u])).values()];
    if (!list.length) return '';
    return section('unlock', `🔒 ${t('How to unlock')} <span>(${list.length})</span>`,
      `<ul class="unlocks">${list.map(u => `<li data-tip-unit="${u.id}">
        <img style="--cc:var(--c${Math.min(u.cost, 5)})" src="${esc(u.icon)}" alt="" loading="lazy">
        <div><b>${esc(uN(u))}</b>${unlockLvl(u) ? `<span class="ulvl">${esc(unlockLvl(u))}</span>` : ''}<p>${esc(unlockText(u))}</p></div></li>`).join('')}</ul>`, 'unlockrow');
  }
  // flex options for a generated comp: units outside the board that share its main traits,
  // preferring units you already have, then better op.gg average placement
  function synergyFlex(c, n = 4) {
    const inB = new Set(c.ids), main = c.mainTraits;
    return SET.units.filter(u => !inB.has(u.id) && u.cost <= 5 && u.traits.some(x => main.includes(x)))
      .map(u => {
        const shared = u.traits.filter(x => main.includes(x));
        return { u, shared, s: shared.length * 2 + (state.units.has(u.id) ? 3 : 0) + (u.stats ? (4.5 - u.stats.avg) * 2 : 0) + u.cost * 0.15 };
      })
      .sort((a, b) => b.s - a.s).slice(0, n)
      .map(x => ({ u: x.u, kind: 'trait', note: listJoin(x.shared.map(tN)) }));
  }
  // badge sits on the top edge of the portrait so it never covers the name
  const unitBadge = (u, carryId, tankId) => u.id === carryId ? `<span class="badge carry">${t('CARRY')}</span>`
    : u.id === tankId ? `<span class="badge tank">${t('TANK')}</span>` : '';

  const tierBadge = (tier, src) => `<span class="tb tier-${TIER_ORDER.includes(tier) ? tier : 'X'}" title="${esc(t('{src} tier {t}', { src, t: tier }) + (tier === 'X' ? t(' (needs a specific augment)') : ''))}">${esc(tier)}</span>`;
  const pct = x => (x * 100).toFixed(x < 0.1 ? 1 : 0) + '%';
  function opLine(o) {
    if (!o) return '';
    return `<span class="opstat" title="${esc(t('op.gg: {name} · {n} games', { name: o.name, n: o.games }))}">op.gg ${tierBadge(o.tier, 'op.gg')} ${t('avg place')} <b>${(+o.avg).toFixed(2)}</b> · ${t('top 4')} <b>${pct(o.top4)}</b> · ${t('win')} <b>${pct(o.win)}</b> · ${t('pick')} <b>${pct(o.pick)}</b></span>`;
  }
  function liveHead() {
    const L = SET.liveInfo; if (!L) return '';
    return `<span class="live"><i></i>${esc(t('TFT Academy {a} · op.gg patch {p} {b}', { a: ago(L.academyUpdated), p: L.patch || '?', b: ago(L.opggUpdated) }))}</span>`;
  }

  // One card for a TFT Academy comp (c.src undefined) or an op.gg comp (c.src === 'op').
  // opts: rank (number shown), compact (tier list), reason (why it is shown, e.g. for an augment), open (items open)
  function metaCard(c, i, opts = {}) {
    const isOp = c.src === 'op';
    const units = c.ids.map(id => UNIT.get(id)).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
    const traits = c.traits || activeTraits(c.ids, { emblems: new Map(), traitBoost: new Map() });
    const why = [];
    if (c.hits?.length) why.push(t('You have {n}: {list}.', { n: c.hits.length, list: listJoin(c.hits.map(id => uN(UNIT.get(id)))) }));
    if (c.augHits?.length) why.push(t('Fits your augment{s}: {list}.', { s: c.augHits.length > 1 ? 's' : '', list: listJoin(c.augHits.map(aN)) }));
    if (c.tip && !opts.compact) why.push(c.tip + (ZH() ? `（${t('Guide tips are in English (from TFT Academy).')}）` : ''));
    const tankId = c.tank || metaTank(c);
    const mainTraits = traits.filter(x => x.idx >= 0 && !x.unique).map(x => x.name);
    const augs = augmentsFor(mainTraits, c.augments, opts.compact ? 4 : 6);
    const role = u => t(u.id === c.main ? 'Main carry' : u.id === tankId ? 'Main tank' : u.kind.tank ? 'Tank' : 'Item holder');
    const flexList = (c.flex || []).map(f => ({ u: UNIT.get(f.id), kind: f.kind })).filter(f => f.u).slice(0, opts.compact ? 4 : 6);
    const holders = units.filter(u => (c.unitItems.get(u.id) || []).length)
      .sort((a, b) => (b.id === c.main) - (a.id === c.main) || (b.id === tankId) - (a.id === tankId));
    const src = isOp ? 'op.gg' : 'TFT Academy';
    return `<article class="panel comp meta ${opts.compact ? 'compact' : ''}">
      ${opts.reason ? `<div class="reason">${esc(opts.reason)}</div>` : ''}
      <div class="comp-head">
        <div class="comp-title">${opts.rank ? `<span class="rank">${i + 1}</span>` : ''}${tierBadge(c.tier, src)}
          <div><h3>${esc(isOp ? c.title : titleText(c.title))}</h3><div class="style">${esc(I.style(c.style))}${c.difficulty ? ' · ' + esc(t(c.difficulty.toLowerCase())) : ''} · <a href="${esc(c.url)}" target="_blank" rel="noopener">${t(isOp ? 'op.gg ↗' : 'TFT Academy guide ↗')}</a></div></div></div>
        ${opLine(c.op)}
      </div>
      <div class="traits">${traits.filter(x => x.idx >= 0 && !x.unique).map(traitChip).join('')}</div>
      <div class="board">${units.map(u => {
        const its = c.unitItems.get(u.id) || [];
        const mini = its.length ? `<div class="held">${its.map(n => `<img src="${esc(itemIcon(n))}" alt="${esc(iN(n))}" data-tip-item="${esc(n)}" data-tip-for="${u.id}">`).join('')}</div>` : '';
        return `<div class="unit cost-${u.cost} ${state.units.has(u.id) ? 'have' : ''}" data-tip-unit="${u.id}"><div class="portrait">${img(u.icon, uN(u))}${mini}${lockMark(u)}</div>${unitBadge(u, c.main, tankId)}<span class="uname">${esc(uN(u))}</span></div>`;
      }).join('')}</div>
      ${opts.compact || !holders.length ? '' : section('items', `${t('Items')} <span>· ${esc(src)} · ${t('% = how often op.gg players build it on that unit')}</span>`,
        holders.map(u => holderBlock(u, c.unitItems.get(u.id), role(u))).join(''), 'itembox', !!opts.open)}
      ${section('pos', t('Positioning'), boardHtml(c.ids, c.pos?.size ? c.pos : autoPositions(c.ids, c.main, tankId), c.main, tankId, !c.pos?.size), 'posrow', !!opts.open)}
      ${earlyRow((c.early || []).map(id => UNIT.get(id)), 'TFT Academy')}
      ${flexRow(flexList)}
      ${unlockRow([...units, ...flexList.map(f => f.u)])}
      ${augRow(augs, 'Recommended augments')}
      ${why.length ? section('notes', t('Notes'), `<ul class="why">${why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>`, 'notesrow') : ''}
    </article>`;
  }

  // ---------- Tier List tab (laid out like TFT Academy's comp tier list) ----------
  const STYLE_FILTERS = {
    all: () => true,
    reroll: c => /Reroll/i.test(c.style),
    fast8: c => /Fast 8/i.test(c.style),
    fast9: c => /Fast (9|10)/i.test(c.style),
  };
  function tierTile(c, idx) {
    const main = UNIT.get(c.main) || UNIT.get(c.ids[0]);
    const units = c.ids.map(id => UNIT.get(id)).sort((a, b) => a.cost - b.cost);
    const locks = units.filter(u => u.unlock).length;
    return `<button class="ctile" data-meta="${idx}" title="${esc(titleText(c.title))}">
      <span class="ctop"><img class="cmain" style="--cc:var(--c${Math.min(main.cost, 5)})" src="${esc(main.icon)}" alt="">
        <span class="cinfo"><b>${esc(titleText(c.title))}</b><em>${esc(I.style(c.style))}${c.difficulty ? ' · ' + esc(t(c.difficulty.toLowerCase())) : ''}</em>
        ${c.op ? `<em class="cop">op.gg ${tierBadge(c.op.tier, 'op.gg')} ${(+c.op.avg).toFixed(2)} · ${pct(c.op.top4)}</em>` : ''}</span></span>
      <span class="cunits">${units.map(u => `<img class="${state.units.has(u.id) ? 'have' : ''}" style="--cc:var(--c${Math.min(u.cost, 5)})" src="${esc(u.icon)}" alt="${esc(uN(u))}">`).join('')}</span>
      ${locks ? `<span class="clock">🔒 ${locks}</span>` : ''}
    </button>`;
  }
  function renderTierView() {
    const el = $('#tierView');
    if (!SET.meta?.length) { el.innerHTML = `<div class="panel empty"><strong>${t('No tier list for this set')}</strong>${t('The live tier list is only available for the current set.')}</div>`; return; }
    const f = STYLE_FILTERS[state.tierFilter] || STYLE_FILTERS.all;
    const groups = TIER_ORDER.map(x => [x, SET.meta.map((c, i) => [c, i]).filter(([c]) => c.tier === x && f(c))]).filter(([, l]) => l.length);
    const fbtn = (k, label) => `<button class="chip ${state.tierFilter === k ? 'on' : ''}" data-tierfilter="${k}">${t(label)}</button>`;
    el.innerHTML = `<div class="results-head"><h2>${t('Comp tier list')}</h2>${liveHead()}</div>
      <div class="chips tierfilters">${fbtn('all', 'All')}${fbtn('fast8', 'Fast 8')}${fbtn('fast9', 'Fast 9')}${fbtn('reroll', 'Reroll')}
        <span class="hint">${t('Click a comp for its board, items, augments and how to play it. X = needs a specific augment.')}</span></div>
      <div class="tierboard">${groups.map(([tier, list]) => `
        <div class="tier-row"><div class="tier-name tier-${tier}">${tier}</div>
          <div class="tier-comps">${list.map(([c, i]) => tierTile(c, i)).join('')}</div></div>`).join('')}
      </div>`;
  }
  // full comp card in a pop-up window
  function openComp(c) {
    $('#modalBody').innerHTML = metaCard(c, 0, { open: true });
    $('#modal').hidden = false;
    document.body.classList.add('noscroll');
  }
  function closeModal() { $('#modal').hidden = true; document.body.classList.remove('noscroll'); }

  // ---------- Comp Finder results ----------
  let renderToken = 0;
  function renderResults() {
    const token = ++renderToken;
    const el = $('#results');
    if (!state.units.size && !state.augs.size) {
      el.innerHTML = `<div class="panel empty"><strong>${t('Nothing picked yet')}</strong>${t("Choose the units you've hit and the augments you took.")}<br>${t('Comps will appear here and update as you go.')}
        ${SET.meta?.length ? `<br><button class="ghost gotier" data-view="tier">${t('See the comp tier list →')}</button>` : ''}</div>`;
      return;
    }
    el.innerHTML = `<div class="panel empty"><strong>${t('Thinking…')}</strong></div>`;
    setTimeout(() => {
      if (token !== renderToken) return;
      const { comps, ctx } = recommend();
      if (token !== renderToken) return;
      // 1. comps your augments call for
      const forAug = SET.meta?.length ? augmentComps() : [];
      const shown = new Set(forAug.flatMap(x => x.comps.map(f => f.c)));
      const REASON = { requires: 'Built around this augment — play it', guide: 'TFT Academy recommends this augment here', trait: 'Uses this augment’s trait as a main trait' };
      const augHtml = forAug.length ? `<div class="results-head"><h2>${t('Comps for your augments')}</h2>${liveHead()}</div>` +
        forAug.map(({ aug, comps: list }) => `<div class="augblock"><div class="augtitle"><img src="${esc(aug.icon)}" alt="">${esc(aN(aug))}${aug.op ? tierBadge(aug.op, 'op.gg') : ''}</div>
          ${list.map(({ c, why }, i) => metaCard(c, i, { reason: t(REASON[why]) })).join('')}</div>`).join('') : '';
      // 2. meta comps that fit your units
      const meta = SET.meta?.length ? rankMeta().filter(c => (c.hits.length || c.augHits.length) && ![...shown].some(s => s.title === c.title)).slice(0, 5) : [];
      el.innerHTML = augHtml + (meta.length ? `<div class="results-head"><h2>${t('Meta comps that fit you')}</h2>${forAug.length ? '' : liveHead()}</div>` +
          meta.map((c, i) => metaCard(c, i, { rank: true })).join('') : '') +
        // 3. synergy builds
        `<div class="results-head"><h2>${t(meta.length || forAug.length ? 'Synergy builds from your picks' : 'Comps for you')}</h2><span>${t('Level {n} boards · ranked by fit', { n: state.level })}</span></div>` +
        comps.map((c, i) => {
          const units = c.ids.map(id => UNIT.get(id)).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
          const d = c.detail;
          const near = closestMeta(c.ids);
          const nearHtml = near ? `<a class="near" href="${esc(near.meta.url)}" target="_blank" rel="noopener" title="${esc(t('Shares {n} units with this TFT Academy comp', { n: near.shared }))}">≈ ${tierBadge(near.meta.tier, 'TFT Academy')} ${esc(titleText(near.meta.title))} <span>${t('({n} shared)', { n: near.shared })}</span></a>` : '';
          return `<article class="panel comp">
            <div class="comp-head">
              <div class="comp-title"><span class="rank">${i + 1}</span><div><h3>${esc(c.title)}</h3><div class="style">${esc(d.style)}</div>${nearHtml}</div></div>
              <div class="fit"><div class="num">${d.fit}%</div><div class="lbl">${t('Fit')}</div><div class="bar"><i style="width:${d.fit}%"></i></div></div>
            </div>
            <div class="traits">${c.traits.filter(x => x.idx >= 0 || x.count >= 2).map(traitChip).join('')}</div>
            <div class="board">${units.map(u => {
              const held = c.items.find(h => h.unit.id === u.id);
              const mini = held ? `<div class="held">${held.items.map(n => `<img src="${esc(itemIcon(n))}" alt="${esc(iN(n))}" data-tip-item="${esc(n)}" data-tip-for="${u.id}">`).join('')}</div>` : '';
              return `<div class="unit cost-${u.cost} ${ctx.have.has(u.id) ? 'have' : ''}" data-tip-unit="${u.id}"><div class="portrait">${img(u.icon, uN(u))}${mini}${lockMark(u)}</div>${unitBadge(u, c.carry.id, c.tank?.id)}<span class="uname">${esc(uN(u))}</span></div>`;
            }).join('')}</div>
            ${section('items', `${t('Items')} <span>· ${t('% = how often op.gg players build it on that unit')}</span>`, c.items.map(h => holderBlock(h.unit, h.items, t(h.role))).join(''), 'itembox')}
            ${section('pos', t('Positioning'), boardHtml(c.ids, autoPositions(c.ids, c.carry.id, c.tank?.id), c.carry.id, c.tank?.id, true), 'posrow')}
            ${earlyRow(d.early)}
            ${(() => { const fl = synergyFlex(c); return flexRow(fl) + unlockRow([...units, ...fl.map(f => f.u)]); })()}
            ${augRow(augmentsFor(c.mainTraits, near ? near.meta.augments.slice(0, 3) : [], 6), 'Recommended augments')}
            ${d.why.length ? section('notes', t('Notes'), `<ul class="why">${d.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>`, 'notesrow') : ''}
          </article>`;
        }).join('');
    }, 10);
  }

  function renderAugTierChips() {
    const hasTiers = SET.augments.some(a => a.tier);
    $$('#augFilter .chip').forEach(b => { if (/^[123]$/.test(b.dataset.tier)) b.classList.toggle('hidden', !hasTiers); });
    if (!hasTiers && /^[123]$/.test(state.augTier)) {
      state.augTier = '0'; $$('#augFilter .chip').forEach(b => b.classList.toggle('on', b.dataset.tier === '0'));
    }
  }

  // top-level views: Comp Finder (picker + results) or Tier List
  function renderView() {
    const v = ['finder', 'tier', 'aug21'].includes(state.view) ? state.view : 'finder';
    $('#finderView').classList.toggle('hidden', v !== 'finder');
    $('#tierView').classList.toggle('hidden', v !== 'tier');
    $('#augView').classList.toggle('hidden', v !== 'aug21');
    $$('.viewbtn').forEach(b => b.classList.toggle('on', b.dataset.view === v));
    if (v === 'tier') renderTierView();
    if (v === 'aug21') renderAugView();
  }
  function renderAll() { renderStatic(); renderAugTierChips(); renderTraitFilter(); renderUnits(); renderAugs(); renderTray(); renderResults(); renderView(); }
  function changed() { save(); renderUnits(); renderAugs(); renderTray(); renderResults(); if (state.view === 'tier') renderTierView(); }

  // ---------- events ----------
  $('#langBtn').addEventListener('click', () => {
    I.set(ZH() ? 'en' : 'zh');
    tip.hidden = true;
    renderAll();
  });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('.modal-x')) closeModal(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); tip.hidden = true; } });
  document.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t || t.id === 'langBtn') return;
    const d = t.dataset;
    if (d.view) {
      state.view = d.view; store.set('view', state.view); tip.hidden = true; renderView(); scrollTo(0, 0);
    } else if (d.meta !== undefined && t.closest('#tierView')) {
      openComp(SET.meta[+d.meta]);
    } else if (d.offer) {
      // 2-1 helper: toggle an offered augment (max 3)
      const i = state.offered.indexOf(d.offer);
      if (i >= 0) state.offered.splice(i, 1); else { state.offered.push(d.offer); if (state.offered.length > 3) state.offered.shift(); }
      tip.hidden = true; renderAugView();
    } else if (d.unoffer) {
      state.offered = state.offered.filter(x => x !== d.unoffer); renderAugView();
    } else if (d.take) {
      state.augs.add(d.take); state.view = 'finder'; store.set('view', 'finder'); changed(); renderView(); scrollTo(0, 0);
    } else if (d.opencomp) {
      const c = findComp(d.opencomp, d.src); if (c) openComp(c);
    } else if (d.tierfilter) {
      state.tierFilter = d.tierfilter; renderTierView();
    } else if (d.pickerToggle !== undefined) {
      const p = $('.picker'); p.classList.toggle('collapsed');
      t.textContent = p.classList.contains('collapsed') ? I.t('Show ▾') : I.t('Hide ▴');
    } else if (d.tab) {
      $('.picker').classList.remove('collapsed'); $('#pickerToggle').textContent = I.t('Hide ▴');
      $$('.tab').forEach(b => b.classList.toggle('active', b === t));
      $('#tab-units').classList.toggle('hidden', d.tab !== 'units');
      $('#tab-augments').classList.toggle('hidden', d.tab !== 'augments');
    } else if (d.unit && t.closest('#unitGrid')) {
      state.units.has(d.unit) ? (state.units.delete(d.unit), state.locked.delete(d.unit)) : state.units.add(d.unit);
      changed();
    } else if (d.aug) {
      state.augs.has(d.aug) ? state.augs.delete(d.aug) : state.augs.add(d.aug);
      changed();
    } else if (d.unpick) { state.units.delete(d.unpick); state.locked.delete(d.unpick); changed(); }
    else if (d.unaug) { state.augs.delete(d.unaug); changed(); }
    else if (d.lock) { state.locked.has(d.lock) ? state.locked.delete(d.lock) : state.locked.add(d.lock); changed(); }
    else if (d.trait !== undefined && t.closest('#traitFilter')) {
      state.traitFilter = state.traitFilter === d.trait ? null : d.trait; renderTraitFilter(); renderUnits();
    } else if (d.tier !== undefined) {
      state.augTier = d.tier; $$('#augFilter .chip').forEach(b => b.classList.toggle('on', b === t)); renderAugs();
    } else if (d.level) { state.level = +d.level; changed(); }
    else if (t.id === 'clearBtn') { state.units.clear(); state.locked.clear(); state.augs.clear(); changed(); }
  });
  $('#unitSearch').addEventListener('input', e => { state.unitQuery = e.target.value; renderUnits(); });
  $('#augSearch').addEventListener('input', e => { state.augQuery = e.target.value; renderAugs(); });
  $('#unitSort').addEventListener('change', e => { state.unitSort = e.target.value; store.set('unitSort', state.unitSort); renderUnits(); });
  $('#augSort').addEventListener('change', e => { state.augSort = e.target.value; store.set('augSort', state.augSort); renderAugs(); });
  $('#setSelect').addEventListener('change', e => { loadSet(e.target.value); save(); renderAll(); });

  // tooltips
  const tip = $('#tip');
  const TIP_SEL = '[data-tip-item],[data-tip-unit],[data-tip-aug],[data-tip-trait]';
  const touch = matchMedia('(hover: none)').matches;
  function place(x, y) {
    const w = tip.offsetWidth, hgt = tip.offsetHeight;
    if (x + w > innerWidth - 8) x = Math.max(8, x - w - 28);
    x = Math.min(Math.max(8, x), Math.max(8, innerWidth - w - 8));
    if (y + hgt > innerHeight - 8) y = Math.max(8, y - hgt - 28);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function showTip(el) {
    let h = '';
    if (el.dataset.tipItem) {
      const name = el.dataset.tipItem;
      const fits = Object.keys(BUILDS).filter(b => BUILDS[b].slice(0, 4).includes(name)).map(b => t(BUILD_LABEL[b]));
      const r = RECIPE.get(name);
      const holder = el.dataset.tipFor ? UNIT.get(el.dataset.tipFor) : null;
      const st = itemStat(holder, name);
      const spc = !st && holder?.special?.find(x => x.name === name);
      h = `<h4>${esc(iN(name))}</h4>` +
        (r ? `<div class="tmuted">${t('Build it from')}</div><div class="tiprecipe">${r.map(c => `<span><img src="${esc(itemIcon(c))}" alt="">${esc(iN(c))}</span>`).join('<i>+</i>')}</div>` : '') +
        (st ? `<div class="tipstats">${esc(t('On {u}: built in {p} of games · avg place {a} · top 4 {b}', { u: uN(holder), p: pct(st.pick), a: st.avg.toFixed(2), b: pct(st.top4) }))}</div>` : '') +
        (spc ? `<div class="tipstats">${esc(t('On {u}: avg place {a} · win {w} · top 4 {b} ({g} games)', { u: uN(holder), a: spc.avg.toFixed(2), w: pct(spc.win), b: pct(spc.top4), g: spc.games.toLocaleString() }))}<br>` +
          `<span class="tmuted">${esc(t(spc.cat === 'artifact' ? 'Artifact — from Ornn anvils / augments' : 'Radiant — from radiant armories / augments'))}</span></div>` : '') +
        `<div class="tmuted">${esc(t('Good on: {list}', { list: listJoin([...new Set(fits)]) || t('situational') }))}</div>`;
    } else if (el.dataset.tipUnit) {
      const u = UNIT.get(el.dataset.tipUnit);
      const its = itemsFor(u, 3);
      const ab = (ZH() && u.abilityZh) || u.ability;
      const s = u.stats;
      const contested = s && SET.pickHot != null && s.pick >= SET.pickHot;
      h = `<h4>${esc(uN(u))} · ${u.cost}${ZH() ? '费' : 'g'}</h4><div class="tmuted">${esc(u.traits.map(tN).join(' · '))}${u.role ? ' · ' + esc(I.role(u.role)) : ''}</div>` +
        (s ? `<div class="tipstats">${esc(t('Avg place {a} · Top 4 {b} · Win {c}', { a: s.avg.toFixed(2), b: pct(s.top4), c: pct(s.win) }))}<br>` +
          `${esc(t('Play rate ≈{p} ({g} games)', { p: pct(s.pick), g: s.games.toLocaleString() }))}${contested ? ` <span class="hot">${t('Contested')}</span>` : ''}</div>` : '') +
        (u.unlock ? `<div class="tipunlock">🔒 <b>${esc(t('How to unlock'))}</b>${unlockLvl(u) ? ` · ${esc(unlockLvl(u))}` : ''}<br>${esc(unlockText(u))}</div>` : '') +
        `<div class="tipitems">${its.map(n => `<span><img src="${esc(itemIcon(n))}" alt="">${esc(iN(n))}</span>`).join('')}</div>` +
        (ab.name ? `<div style="margin-top:6px"><b>${esc(ab.name)}</b>\n${esc(ab.desc.slice(0, 320))}</div>` : '');
    } else if (el.dataset.tipAug) {
      const a = AUG.get(el.dataset.tipAug);
      const rar = a.tier ? t(['', 'Silver', 'Gold', 'Prismatic'][a.tier]) : '';
      h = `<h4>${esc(aN(a))}</h4>` + ((a.op || rar) ? `<div class="tmuted">${[rar, a.op ? t('op.gg augment tier {t}', { t: a.op }) : ''].filter(Boolean).join(' · ')}</div>` : '') + esc(aD(a));
    } else {
      const tr = TRAIT.get(el.dataset.tipTrait);
      const units = SET.units.filter(u => u.traits.includes(tr.name)).map(u => `${uN(u)} (${u.cost})`);
      const desc = tr.desc === 'Unique trait.' ? t('Unique trait.') : tr.desc;
      h = `<h4>${esc(tN(tr.name))}</h4><div class="tmuted">${esc(t('Breakpoints: {list}', { list: tr.bp.map(b => b.n).join(' / ') }))}</div>\n${esc(desc.slice(0, 380))}\n<div class="tmuted">${esc(listJoin(units))}</div>`;
    }
    tip.innerHTML = h; tip.hidden = false;
  }
  if (!touch) {
    // hover shows info; clicking an item pins its info (components, stats) until you click elsewhere
    let pinned = false;
    document.addEventListener('mouseover', e => {
      if (pinned) return;
      const el = e.target.closest(TIP_SEL);
      if (!el) { tip.hidden = true; return; }
      showTip(el); place(e.clientX + 14, e.clientY + 14);
    });
    document.addEventListener('mousemove', e => { if (!tip.hidden && !pinned) place(e.clientX + 14, e.clientY + 14); });
    document.addEventListener('click', e => {
      const el = e.target.closest('[data-tip-item]');
      if (!el) { if (pinned) { pinned = false; tip.hidden = true; } return; }
      showTip(el); pinned = true;
      const r = el.getBoundingClientRect(); place(r.left, r.bottom + 6);
    });
  } else {
    // phones: tap a unit/item/augment/trait in the results to show its info, tap anywhere else to close
    document.addEventListener('click', e => {
      const el = e.target.closest(TIP_SEL);
      if (!el || !el.closest('#results, #pickTray, #modal') || e.target.closest('a, button')) { tip.hidden = true; return; }
      showTip(el);
      const r = el.getBoundingClientRect();
      place(r.left, r.bottom + 6);
    });
    addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
  }

  // ---------- boot ----------
  applyLive();
  loadSet(state.setId);
  renderAll();
})();
