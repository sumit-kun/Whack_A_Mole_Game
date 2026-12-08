(() => {
  'use strict';

  /* ============ Config ============ */
  const ROUND_MS = 60000;
  const TICK_MS = 100;
  const TIME_CAP = ROUND_MS + 3000;
  const COMBO_TARGET = 5;
  const COMBO_BONUS = 25;
  const BEST_KEY = 'whack-a-mole-best';

  const MODES = {
    easy:   { label: 'Easy',   minGap: 800, maxGap: 1200, upTime: 1400, maxUp: 1 },
    medium: { label: 'Medium', minGap: 550, maxGap: 950,  upTime: 1000, maxUp: 2 },
    hard:   { label: 'Hard',   minGap: 330, maxGap: 650,  upTime: 700,  maxUp: 3 },
  };

  const MOLE_TYPES = {
    garden: { name: 'Garden mole', points: 10, chance: 0.70 },
    golden: { name: 'Golden mole', points: 30, chance: 0.20 },
    star:   { name: 'Star mole',   points: 50, chance: 0.10, timeBonus: 1000 },
  };

  const ICONS = {
    play:  '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/></svg>',
  };

  /* ============ DOM refs ============ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const dom = {
    field: $('#field'),
    overlay: $('#overlay'),
    ovTitle: $('#ovTitle'),
    ovText: $('#ovText'),
    ovStats: $('#ovStats'),
    ovBtn: $('#ovBtn'),
    score: $('#score'),
    streak: $('#streak'),
    comboDots: $$('#comboDots span'),
    comboText: $('#comboText'),
    timeText: $('#timeText'),
    timeFill: $('#timeFill'),
    timeBox: $('#timerBox'),
    timeBar: $('#timeBar'),
    best: $('#best'),
    bestTop: $('#bestTop'),
    paceLabel: $('#paceLabel'),
    plate: $('#plate'),
    log: $('#log'),
    sounds: $$('.js-sound'),
    pauses: $$('.js-pause'),
    modes: $$('.mode-btn'),
  };

  /* ============ State ============ */
  const state = {
    status: 'idle',          // idle | playing | paused | over
    mode: 'medium',
    score: 0,
    streak: 0,
    bestStreak: 0,
    combo: 0,
    hits: 0,
    misses: 0,
    timeLeft: ROUND_MS,
    best: loadBest(),
    muted: false,
  };

  const holes = [];
  let spawnTimer = null;
  let tickTimer = null;
  let audioCtx = null;
  let lastShownScore = 0;

  function loadBest() {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (_) { return 0; }
  }
  function saveBest(value) {
    try { localStorage.setItem(BEST_KEY, String(value)); } catch (_) { /* storage unavailable */ }
  }

  /* ============ Mole artwork ============ */
  function moleSVG(type) {
    const palettes = {
      garden: { fur: '#a46b3c', fur2: '#7d4b26', muzzle: '#f2d6b3', ear: '#e9a5a0' },
      golden: { fur: '#e0a845', fur2: '#b5772a', muzzle: '#fff2cf', ear: '#f5b7a8' },
      star:   { fur: '#9d7fe0', fur2: '#6f52b8', muzzle: '#efe6ff', ear: '#f7b6d6' },
    };
    const p = palettes[type];

    const eyes = type === 'garden'
      ? '<path d="M37 56q9-9 18 0M65 56q9-9 18 0" fill="none" stroke="#2b1a0c" stroke-width="3.5" stroke-linecap="round"/>'
      : '<circle cx="46" cy="56" r="8" fill="#fff"/><circle cx="74" cy="56" r="8" fill="#fff"/>' +
        '<circle cx="47" cy="57" r="4" fill="#2b1a0c"/><circle cx="75" cy="57" r="4" fill="#2b1a0c"/>';

    let extra = '';
    if (type === 'star') {
      extra =
        '<circle cx="46" cy="56" r="13" fill="rgba(255,236,140,.25)" stroke="#f7c948" stroke-width="3"/>' +
        '<circle cx="74" cy="56" r="13" fill="rgba(255,236,140,.25)" stroke="#f7c948" stroke-width="3"/>' +
        '<path d="M59 56h2" stroke="#f7c948" stroke-width="3"/>' +
        '<text x="46" y="62" font-size="14" text-anchor="middle" fill="#ffe27a">★</text>' +
        '<text x="74" y="62" font-size="14" text-anchor="middle" fill="#ffe27a">★</text>';
    } else if (type === 'golden') {
      extra = '<text x="98" y="22" font-size="16" fill="#fff0a0">✦</text>';
    }

    return `
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="25" cy="38" r="13" fill="${p.fur2}"/>
        <circle cx="95" cy="38" r="13" fill="${p.fur2}"/>
        <circle cx="25" cy="38" r="7" fill="${p.ear}"/>
        <circle cx="95" cy="38" r="7" fill="${p.ear}"/>
        <ellipse cx="60" cy="66" rx="46" ry="45" fill="${p.fur}"/>
        <ellipse cx="60" cy="88" rx="26" ry="19" fill="${p.muzzle}"/>
        <circle cx="36" cy="80" r="4.5" fill="#f08a8a" opacity=".6"/>
        <circle cx="84" cy="80" r="4.5" fill="#f08a8a" opacity=".6"/>
        ${eyes}
        ${extra}
        <ellipse cx="60" cy="76" rx="9" ry="6.5" fill="#2b1a0c"/>
        <path d="M52 88q8 7 16 0" fill="none" stroke="#2b1a0c" stroke-width="2.5" stroke-linecap="round"/>
        <ellipse cx="36" cy="106" rx="12" ry="8" fill="#fff6e6" stroke="${p.fur2}" stroke-width="2"/>
        <ellipse cx="84" cy="106" rx="12" ry="8" fill="#fff6e6" stroke="${p.fur2}" stroke-width="2"/>
        <path d="M32 106h8M80 106h8" stroke="${p.fur2}" stroke-width="1.5"/>
      </svg>`;
  }

  /* ============ Audio (Web Audio API) ============ */
  function tone(freq, dur = 0.12, type = 'sine', vol = 0.12, delay = 0) {
    if (state.muted) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t0 = audioCtx.currentTime + delay;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(vol, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch (_) { /* audio not supported */ }
  }

  const SFX = {
    whack:  () => { tone(540, 0.1, 'triangle', 0.15); tone(260, 0.14, 'sine', 0.1, 0.03); },
    star:   () => [660, 880, 1320].forEach((f, i) => tone(f, 0.16, 'square', 0.05, i * 0.07)),
    combo:  () => [784, 988, 1175].forEach((f, i) => tone(f, 0.18, 'triangle', 0.12, i * 0.08)),
    miss:   () => tone(170, 0.2, 'sawtooth', 0.06),
    escape: () => tone(320, 0.18, 'sine', 0.08),
    tick:   () => tone(880, 0.05, 'square', 0.04),
    start:  () => [392, 523, 659].forEach((f, i) => tone(f, 0.12, 'triangle', 0.12, i * 0.09)),
    over:   () => [523, 392, 330].forEach((f, i) => tone(f, 0.28, 'triangle', 0.14, i * 0.2)),
  };

  /* ============ Field construction ============ */
  function buildField() {
    for (let i = 0; i < 9; i++) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'hole';
      el.dataset.index = i;
      el.setAttribute('aria-label', `Hole ${i + 1}`);
      el.innerHTML = `
        <span class="cavity"></span>
        <span class="clip"><span class="mole"></span></span>
        <span class="num">${i + 1}</span>`;
      dom.field.appendChild(el);
      holes.push({
        index: i,
        el,
        mole: el.querySelector('.mole'),
        active: false,
        whacked: false,
        type: null,
        timeout: null,
      });
    }
  }

  function buildLegend() {
    $$('[data-legend]').forEach(el => { el.innerHTML = moleSVG(el.dataset.legend); });
  }

  /* ============ Rendering helpers ============ */
  function updateHUD() {
    const secs = Math.max(0, Math.ceil(state.timeLeft / 1000) - 1);
    dom.timeText.textContent = `0:${String(secs).padStart(2, '0')}`;
    dom.timeFill.style.width = `${Math.min(100, (state.timeLeft / ROUND_MS) * 100)}%`;

    const low = state.status === 'playing' && state.timeLeft <= 10000;
    dom.timeBox.classList.toggle('danger', low);
    dom.timeBar.classList.toggle('danger', low);

    dom.score.textContent = state.score;
    if (state.score !== lastShownScore) {
      dom.score.classList.remove('bump');
      void dom.score.offsetWidth;
      dom.score.classList.add('bump');
      lastShownScore = state.score;
    }
    dom.streak.textContent = state.streak;

    const shownBest = Math.max(state.best, state.score);
    dom.best.textContent = shownBest;
    dom.bestTop.textContent = shownBest;

    dom.comboDots.forEach((d, i) => d.classList.toggle('on', i < state.combo));
    dom.comboText.textContent = `COMBO ${state.combo}/${COMBO_TARGET} · +${COMBO_BONUS}`;
  }

  function syncControls() {
    dom.pauses.forEach(b => {
      b.innerHTML = state.status === 'playing' ? ICONS.pause : ICONS.play;
      b.setAttribute('aria-label', state.status === 'playing' ? 'Pause' : 'Play');
    });
    dom.sounds.forEach(b => {
      b.classList.toggle('muted', state.muted);
      b.setAttribute('aria-pressed', String(state.muted));
    });
    dom.modes.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === state.mode)));
    dom.paceLabel.textContent = `${MODES[state.mode].label} pace`;
    dom.plate.classList.toggle('paused', state.status === 'paused');
  }

  function log(text, kind = '') {
    const li = document.createElement('li');
    li.className = kind;
    li.textContent = text;
    dom.log.prepend(li);
    while (dom.log.children.length > 3) dom.log.lastElementChild.remove();
  }

  function popText(hole, text, cls = '') {
    const p = document.createElement('span');
    p.className = `pop ${cls}`.trim();
    p.textContent = text;
    hole.el.appendChild(p);
  }

  function showOverlay({ title, text, button, stats = null }) {
    dom.ovTitle.textContent = title;
    dom.ovText.textContent = text;
    dom.ovBtn.textContent = button;
    dom.ovStats.innerHTML = '';
    if (stats) {
      stats.forEach(([label, value]) => {
        const d = document.createElement('div');
        d.innerHTML = `<b>${value}</b><span>${label}</span>`;
        dom.ovStats.appendChild(d);
      });
    }
    dom.ovStats.hidden = !stats;
    dom.overlay.classList.add('show');
  }

  function hideOverlay() {
    dom.overlay.classList.remove('show');
  }

  /* ============ Mole lifecycle ============ */
  function pickType() {
    let r = Math.random();
    for (const [key, t] of Object.entries(MOLE_TYPES)) {
      r -= t.chance;
      if (r < 0) return key;
    }
    return 'garden';
  }

  function spawnMole() {
    if (state.status !== 'playing') return;
    const m = MODES[state.mode];
    const free = holes.filter(h => !h.active);
    const upCount = holes.length - free.length;
    if (!free.length || upCount >= m.maxUp) return;

    const h = free[Math.floor(Math.random() * free.length)];
    h.active = true;
    h.whacked = false;
    h.type = pickType();
    h.mole.className = `mole ${h.type}`;
    h.mole.innerHTML = moleSVG(h.type);
    h.el.classList.add('up');
    h.timeout = setTimeout(() => escapeMole(h), m.upTime);
  }

  function hideMole(h) {
    clearTimeout(h.timeout);
    h.active = false;
    h.whacked = false;
    h.type = null;
    h.el.classList.remove('up', 'whacked');
  }

  function escapeMole(h) {
    if (!h.active || h.whacked) return;
    const type = h.type;
    hideMole(h);
    document.dispatchEvent(new CustomEvent('mole:escaped', { detail: { index: h.index, type } }));
  }

  function scheduleSpawn() {
    const m = MODES[state.mode];
    const gap = m.minGap + Math.random() * (m.maxGap - m.minGap);
    spawnTimer = setTimeout(() => {
      spawnMole();
      scheduleSpawn();
    }, gap);
  }

  function whack(index, source = 'pointer') {
    const h = holes[index];
    if (!h) return;

    if (state.status !== 'playing') {
      if (state.status === 'paused') log('Resume the game first!', 'sys');
      return;
    }
    if (h.whacked) return;

    if (!h.active) {
      document.dispatchEvent(new CustomEvent('mole:missed', { detail: { index, source } }));
      return;
    }

    h.whacked = true;
    clearTimeout(h.timeout);
    h.el.classList.add('whacked');
    setTimeout(() => hideMole(h), 180);

    document.dispatchEvent(new CustomEvent('mole:whacked', {
      detail: { index, type: h.type, points: MOLE_TYPES[h.type].points, source },
    }));
  }

  /* ============ Game flow ============ */
  function stopTimers() {
    clearInterval(tickTimer);
    clearTimeout(spawnTimer);
    tickTimer = null;
    spawnTimer = null;
  }

  function clearAllHoles() {
    holes.forEach(hideMole);
  }

  function resetRound() {
    stopTimers();
    clearAllHoles();
    Object.assign(state, {
      score: 0, streak: 0, bestStreak: 0, combo: 0,
      hits: 0, misses: 0, timeLeft: ROUND_MS,
    });
    lastShownScore = -1;
    dom.log.innerHTML = '';
  }

  function startGame() {
    if (state.status === 'playing') return;
    if (state.status === 'paused') return resumeGame();

    resetRound();
    state.status = 'playing';
    hideOverlay();
    tickTimer = setInterval(tick, TICK_MS);
    spawnMole();
    scheduleSpawn();
    syncControls();
    updateHUD();
    document.dispatchEvent(new CustomEvent('game:start', { detail: { mode: state.mode } }));
  }

  function pauseGame() {
    if (state.status !== 'playing') return;
    state.status = 'paused';
    stopTimers();
    clearAllHoles();
    syncControls();
    updateHUD();
    document.dispatchEvent(new CustomEvent('game:paused'));
  }

  function resumeGame() {
    if (state.status !== 'paused') return;
    state.status = 'playing';
    tickTimer = setInterval(tick, TICK_MS);
    scheduleSpawn();
    hideOverlay();
    syncControls();
    updateHUD();
    document.dispatchEvent(new CustomEvent('game:resumed'));
  }

  function togglePause() {
    if (state.status === 'playing') pauseGame();
    else if (state.status === 'paused') resumeGame();
  }

  function primaryAction() {
    if (state.status === 'playing') pauseGame();
    else if (state.status === 'paused') resumeGame();
    else startGame();
  }

  function tick() {
    if (state.status !== 'playing') return;
    const before = Math.ceil(state.timeLeft / 1000);
    state.timeLeft = Math.max(0, state.timeLeft - TICK_MS);
    const after = Math.ceil(state.timeLeft / 1000);
    if (after !== before && after <= 5 && after > 0) SFX.tick();
    updateHUD();
    if (state.timeLeft <= 0) endGame();
  }

  function endGame() {
    state.status = 'over';
    stopTimers();
    clearAllHoles();
    const newBest = state.score > state.best;
    if (newBest) {
      state.best = state.score;
      saveBest(state.best);
    }
    syncControls();
    updateHUD();
    document.dispatchEvent(new CustomEvent('game:over', {
      detail: {
        score: state.score,
        newBest,
        hits: state.hits,
        misses: state.misses,
        bestStreak: state.bestStreak,
      },
    }));
  }

  function toggleMute() {
    state.muted = !state.muted;
    syncControls();
    log(state.muted ? 'Sound off' : 'Sound on', 'sys');
    if (!state.muted) SFX.tick();
  }

  function setMode(mode) {
    state.mode = mode;
    syncControls();
    document.dispatchEvent(new CustomEvent('mode:changed', { detail: { mode } }));
  }

  /* ============ Custom event listeners (game logic) ============ */
  document.addEventListener('mole:whacked', e => {
    const { index, type, points } = e.detail;
    const t = MOLE_TYPES[type];

    state.hits++;
    state.streak++;
    state.combo++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.score += points;

    popText(holes[index], `+${points}`);
    let msg = `${t.name} whacked! +${points}`;

    if (t.timeBonus) {
      state.timeLeft = Math.min(TIME_CAP, state.timeLeft + t.timeBonus);
      msg += ' · +1s';
    }

    (type === 'star' ? SFX.star : SFX.whack)();
    log(msg, 'hit');

    if (state.combo >= COMBO_TARGET) {
      state.combo = 0;
      state.score += COMBO_BONUS;
      document.dispatchEvent(new CustomEvent('combo:bonus', { detail: { bonus: COMBO_BONUS, index } }));
    }
    updateHUD();
  });

  document.addEventListener('combo:bonus', e => {
    const { bonus, index } = e.detail;
    popText(holes[index], `COMBO +${bonus}`, 'combo');
    SFX.combo();
    log(`Combo! +${bonus} bonus`, 'bonus');
  });

  const handleMiss = () => {
    state.misses++;
    state.streak = 0;
    state.combo = 0;
    updateHUD();
  };

  document.addEventListener('mole:escaped', e => {
    const { index, type } = e.detail;
    SFX.escape();
    popText(holes[index], 'MISS', 'bad');
    log(`${MOLE_TYPES[type].name} got away! Streak reset`, 'miss');
    handleMiss();
  });

  document.addEventListener('mole:missed', e => {
    const { index } = e.detail;
    SFX.miss();
    const h = holes[index];
    h.el.classList.remove('miss');
    void h.el.offsetWidth;
    h.el.classList.add('miss');
    log('Empty hole! Streak reset', 'miss');
    handleMiss();
  });

  document.addEventListener('mode:changed', e => {
    log(`${MODES[e.detail.mode].label} mode selected`, 'sys');
  });

  document.addEventListener('game:start', () => {
    SFX.start();
    log('Round started. Whack away!', 'sys');
  });

  document.addEventListener('game:paused', () => {
    showOverlay({
      title: 'Paused',
      text: 'Your moles are hiding underground. Press P or Space to get back to whacking.',
      button: 'Resume',
    });
    log('Paused', 'sys');
  });

  document.addEventListener('game:resumed', () => {
    log('Back in the garden!', 'sys');
  });

  document.addEventListener('game:over', e => {
    const d = e.detail;
    const total = d.hits + d.misses;
    const accuracy = total ? Math.round((d.hits / total) * 100) : 0;
    SFX.over();
    log(`Round over! Final score ${d.score}`, 'bonus');
    showOverlay({
      title: d.newBest ? 'New best!' : "Time's up!",
      text: d.newBest
        ? `You smashed the record with ${d.score} points. The garden is safe… for now.`
        : `You scored ${d.score} points. Give it another go and beat your best.`,
      button: 'Play again',
      stats: [
        ['Hits', d.hits],
        ['Accuracy', `${accuracy}%`],
        ['Best streak', d.bestStreak],
      ],
    });
  });

  /* ============ DOM event listeners (input) ============ */

  // Pointer events: one handler on the field (event delegation) for mouse, touch and pen.
  dom.field.addEventListener('pointerdown', e => {
    const hole = e.target.closest('.hole');
    if (hole) whack(Number(hole.dataset.index), 'pointer');
  });

  // Keyboard-initiated clicks on focused holes (detail === 0 means not a mouse click).
  dom.field.addEventListener('click', e => {
    if (e.detail !== 0) return;
    const hole = e.target.closest('.hole');
    if (hole) whack(Number(hole.dataset.index), 'keyboard');
  });

  // Global keyboard shortcuts.
  document.addEventListener('keydown', e => {
    if (e.repeat) return;
    const key = e.key.toLowerCase();

    if (/^[1-9]$/.test(key)) {
      e.preventDefault();
      whack(Number(key) - 1, 'keyboard');
      return;
    }

    switch (key) {
      case ' ':
        e.preventDefault();
        primaryAction();
        break;
      case 'p':
      case 'escape':
        togglePause();
        break;
      case 'm':
        toggleMute();
        break;
      case 'r':
        if (state.status === 'idle' || state.status === 'over') startGame();
        break;
    }
  });

  // Auto-pause when the player switches tabs.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseGame();
  });

  // Mode chips.
  dom.modes.forEach(btn => btn.addEventListener('click', () => {
    if (state.status === 'playing' || state.status === 'paused') {
      log('Finish the round before changing mode.', 'sys');
      return;
    }
    setMode(btn.dataset.mode);
  }));

  // Sound + pause/play + overlay buttons.
  dom.sounds.forEach(b => b.addEventListener('click', toggleMute));
  dom.pauses.forEach(b => b.addEventListener('click', primaryAction));
  dom.ovBtn.addEventListener('click', primaryAction);

  /* ============ Init ============ */
  buildField();
  buildLegend();
  syncControls();
  updateHUD();
  showOverlay({
    title: 'Ready to whack?',
    text: 'Moles pop out of random holes. Whack them before they hide, keep your streak alive, and chain 5 hits for a combo bonus.',
    button: 'Start round',
  });
  log('Welcome to Hole No. 09! Pick a mode and press Start.', 'sys');
})();
