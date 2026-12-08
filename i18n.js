// UI translations. Keys are the English text; {name} placeholders are filled in by t().
// Game names (units, traits, items, augments) come from Riot's official zh_CN data in data.js / live.js.
window.I18N = (() => {
  const ZH = {
    // header / picker
    'Comp Finder': '阵容推荐',
    'Pick what you were given. Get comps that fit it.': '选择你拿到的弈子和强化符文，推荐适合你的阵容。',
    'Set': '赛季',
    'Patch {v}': '版本 {v}',
    'Units': '弈子',
    'Augments': '强化符文',
    'Search units or traits…': '搜索弈子或羁绊…',
    'Search augments…': '搜索强化符文…',
    'All': '全部', 'Silver': '白银', 'Gold': '黄金', 'Prismatic': '棱彩', 'Trait-linked': '羁绊相关',
    'SILVER': '白银', 'GOLD': '黄金', 'PRISM': '棱彩',
    '{n}-cost': '{n}费',
    'No units match.': '没有匹配的弈子。',
    'No augments match.': '没有匹配的强化符文。',
    'Your picks': '你的选择',
    'Lvl {n}': '{n}级',
    'The board size the comps are built for': '阵容按此人口计算',
    'Clear': '清空',
    "Click units you hit or are holding, and augments you took. Click a picked unit's 🔒 to force it into every comp.":
      '点选你已有的弈子和已选的强化符文。点击已选弈子的 🔒 可让它出现在每个推荐阵容里。',
    'Force into every comp': '锁定到每个阵容',
    'Remove': '移除',

    // results
    'Nothing picked yet': '还没有选择',
    "Choose the units you've hit and the augments you took.": '选择你拿到的弈子和强化符文，',
    'Comps will appear here and update as you go.': '推荐阵容会显示在这里并实时更新。',
    'Thinking…': '计算中…',
    'Current tier list': '当前阵容梯度',
    'Pick units or augments to see which of these fit your game. X tier = needs a specific augment.':
      '选择弈子或强化符文，看看哪些阵容适合你这局。X 级 = 需要特定强化符文。',
    '{n} comps': '{n} 套阵容',
    'Meta comps that fit you': '适合你的版本强势阵容',
    'Synergy builds from your picks': '根据你的选择搭配的羁绊阵容',
    'Comps for you': '为你推荐的阵容',
    'Level {n} boards · ranked by fit': '{n}级人口 · 按匹配度排序',
    'Fit': '匹配度',
    'CARRY': '主C', 'TANK': '主坦',
    'Main carry': '主C', 'Second carry': '副C', 'Tank': '坦克', 'Main tank': '主坦', 'Item holder': '装备位',
    'Recommended items — components shown after each item': '推荐装备 — 每件装备后显示合成材料',
    'Items (TFT Academy) — components shown after each item': '装备（TFT Academy）— 每件装备后显示合成材料',
    'Recommended augments': '推荐强化符文',
    'Early core:': '前期过渡：',
    'TFT Academy guide ↗': 'TFT Academy 攻略 ↗',
    'Shares {n} units with this TFT Academy comp': '与此 TFT Academy 阵容有 {n} 个相同弈子',
    '({n} shared)': '（{n} 个相同）',
    '{src} tier {t}': '{src} 评级 {t}',
    ' (needs a specific augment)': '（需要特定强化符文）',
    'avg place': '平均名次', 'top 4': '前四率', 'win': '吃鸡率', 'pick': '登场率',
    'op.gg: {name} · {n} games': 'op.gg：{name} · {n} 场',
    'TFT Academy {a} · op.gg patch {p} {b}': 'TFT Academy {a} · op.gg 版本 {p} {b}',
    '{n} min ago': '{n} 分钟前', '{n} h ago': '{n} 小时前', '{n} days ago': '{n} 天前', 'unknown': '未知',

    // reasons
    'You have {n}: {list}.': '你已有 {n} 个：{list}。',
    'Fits your augment{s}: {list}.': '契合你的强化符文：{list}。',
    'Uses {n} of your {m} picked unit{s}{list}.': '用到你所选 {m} 个弈子中的 {n} 个{list}。',
    'Activates your augment{s}: {list}.': '激活你的强化符文：{list}。',
    'Max breakpoint on {list}.': '{list} 达到最高层级。',
    'One unit or emblem away from: {list}.': '再差一个弈子或纹章即可激活：{list}。',
    'Reroll at level {lvl} for a 3★ {u}, then level up.': '{lvl}级 D牌追三星{u}，之后再升人口。',
    'Slow roll at level 7 for a 3★ {u}.': '7级慢 D 追三星{u}。',
    'Fast 8: push levels and roll for 2★ {u}.': '速8：快速升人口，搜二星{u}。',
    'Unlock {u} and build around it at level 9.': '解锁{u}，9级围绕它组阵容。',
    'Fast 9 / econ: stabilise, then hit level 9 for {u}.': '速9 / 运营：先稳血，再上9级找{u}。',
    'Guide tips are in English (from TFT Academy).': '攻略提示为英文（来自 TFT Academy）。',

    // tooltips
    'Good on: {list}': '适合：{list}',
    'situational': '视情况而定',
    'Breakpoints: {list}': '激活层级：{list}',
    'Unique trait.': '独特羁绊。',
    'Attack-speed AD carry': '攻速型物理主C', 'AD caster': '物理技能型', 'AP caster': '法系技能型',
    'Attack-speed AP carry': '攻速型法系主C', 'AD bruiser': '物理战士', 'AP bruiser': '法系战士',
    'AD assassin': '物理刺客', 'AP assassin': '法系刺客', 'Carry': '主C',

    // stats, sorting, flex
    'Flex units': '灵活位弈子',
    'How to unlock': '解锁条件',
    'Unlockable': '需解锁',
    'Level {n}+': '{n}级及以上',
    'Notes': '说明',
    'Early game (before level 7)': '前期阵容（7级前）',
    'Add on level up': '升人口加入',
    'Late game': '后期替换',
    'op.gg flex': 'op.gg 灵活位',
    'Sort': '排序',
    'Name': '名称',
    'Best avg place': '平均名次最好',
    'Least contested': '最少人玩',
    'Most played': '最多人玩',
    'op.gg tier': 'op.gg 评级',
    'avg place (lower = better)': '平均名次（越低越好）',
    'play rate (red = contested)': '登场率（红色 = 热门/易撞）',
    'op.gg tier beside each augment (no win/pick rates exist for augments this set)': '每个强化符文旁为 op.gg 评级（本赛季没有强化符文胜率/选取率数据）',
    'op.gg augment tier {t}': 'op.gg 符文评级 {t}',
    'Avg place {a} · Top 4 {b} · Win {c}': '平均名次 {a} · 前四率 {b} · 吃鸡率 {c}',
    'Play rate ≈{p} ({g} games)': '登场率 ≈{p}（{g} 场）',
    'Contested': '热门易撞',

    // tft academy style / difficulty
    'easy': '简单', 'medium': '中等', 'hard': '困难',

    // footer
    'footer': '阵容梯度：<a href="https://tftacademy.com/tierlist/comps" target="_blank" rel="noopener">TFT Academy</a> · 数据与出装：<a href="https://op.gg/tft/meta-trends/comps" target="_blank" rel="noopener">op.gg</a>（自动更新）。弈子与强化符文：Riot Data Dragon + tft.ninja，版本 <span id="patch2"></span>。旧赛季：Community Dragon。与 Riot、TFT Academy、op.gg 无关联。',
  };
  const ROLE_ZH = { Magic: '法系', Attack: '物理', Hybrid: '混合', Tank: '坦克', Fighter: '战士', Caster: '法师',
    Marksman: '射手', Assassin: '刺客', Specialist: '特殊', AP: '法系', AD: '物理', Carry: '主C', Reaper: '刺客' };

  let lang = 'en';
  try { lang = localStorage.getItem('tftcf:lang') || (/^zh/i.test(navigator.language) ? 'zh' : 'en'); } catch { /* ignore */ }

  function t(s, v) {
    let out = (lang === 'zh' && ZH[s]) || s;
    if (v) out = out.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
    return out;
  }
  // "4-Cost Fast 8" -> "4费 速8", "1-Cost Reroll" -> "1费 D牌"
  function style(s) {
    if (lang !== 'zh' || !s) return s;
    return s.replace(/(\d)-Cost/g, '$1费').replace(/Fast (\d)/g, '速$1').replace(/Reroll/g, 'D牌')
      .replace(/Slow Roll/gi, '慢D').replace(/Flex/g, '灵活');
  }
  function role(r) {
    if (lang !== 'zh' || !r) return r;
    return r.replace(/^(AP|AD)(?=[A-Z])/, '$1 ').split(' ').map(w => ROLE_ZH[w] || w).join('');
  }
  return {
    t, style, role,
    get lang() { return lang; },
    set(l) { lang = l; try { localStorage.setItem('tftcf:lang', l); } catch { /* ignore */ } },
  };
})();
