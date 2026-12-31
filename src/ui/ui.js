// DOM interface: title screen, HUD, announcements, settings and the summary.
import * as THREE from 'three';
import { BALLS, BALL_ORDER, ballSwatch } from '../game/balls.js';
import { MODES } from '../game/match.js';
import { ARENAS } from '../game/arenas/index.js';

const $ = (id) => document.getElementById(id);
const _p = new THREE.Vector3();

const ICONS = {
  tower: '<rect x="14" y="6" width="20" height="6" rx="2"/><rect x="11" y="14" width="26" height="6" rx="2"/><rect x="14" y="22" width="20" height="6" rx="2"/><rect x="11" y="30" width="26" height="6" rx="2"/><rect x="14" y="38" width="20" height="6" rx="2"/>',
  castle: '<path d="M8 44V20h5v-6h4v6h4v-6h6v6h4v-6h4v6h5v24H28V32a4 4 0 0 0-8 0v12z"/><path d="M24 2l7 5-7 3z"/>',
  pirate: '<path d="M6 34h36l-6 9H12z"/><path d="M22 6h3v26h-3z"/><path d="M26 8l13 10-13 8z"/>',
  candy: '<circle cx="24" cy="24" r="11"/><path d="M4 16l10 4v8L4 32zM44 16l-10 4v8l10 4z"/>',
  temple: '<path d="M4 16L24 4l20 12v4H4z"/><rect x="8" y="22" width="5" height="16"/><rect x="17" y="22" width="5" height="16"/><rect x="26" y="22" width="5" height="16"/><rect x="35" y="22" width="5" height="16"/><rect x="4" y="40" width="40" height="5"/>',
  cosmic: '<circle cx="24" cy="24" r="10"/><path d="M3 31c5 6 37-8 42-15-1 9-39 24-42 15z"/><circle cx="40" cy="8" r="2.5"/><circle cx="8" cy="12" r="1.8"/>',
};

export class UI {
  constructor() {
    this.game = null;
    this.choice = { mode: 'versus', arena: ARENAS[0].id };
    this.shown = [0, 0];
    this.bannerQueue = [];
    this.bannerBusy = 0;
    this.hints = { aim: false, orbit: false };
    this.trayOrder = [];
    try {
      const s = JSON.parse(localStorage.getItem('brickroll.menu') ?? '{}');
      if (MODES[s.mode]) this.choice.mode = s.mode;
      if (ARENAS.some((a) => a.id === s.arena)) this.choice.arena = s.arena;
      if (s.names) { $('name-0').value = s.names[0] ?? ''; $('name-1').value = s.names[1] ?? ''; }
    } catch { /* storage unavailable */ }
  }

  bind(game, stage, audio) {
    this.game = game;
    this.stage = stage;
    this.audio = audio;

    // Mode and arena pickers.
    const modes = $('mode-list');
    for (const [id, m] of Object.entries(MODES)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mode';
      b.setAttribute('role', 'radio');
      b.dataset.id = id;
      b.innerHTML = `<b>${m.name}</b><small>${m.blurb}</small>`;
      b.onclick = () => { audio.unlock(); audio.click(); this.choice.mode = id; this.refreshMenu(); };
      modes.append(b);
    }
    const arenas = $('arena-list');
    for (const a of ARENAS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'arena';
      b.setAttribute('role', 'radio');
      b.dataset.id = a.id;
      b.style.background = `linear-gradient(150deg, ${a.card[0]}, ${a.card[1]})`;
      b.innerHTML = `<svg viewBox="0 0 48 48" fill="rgba(255,255,255,0.9)" aria-hidden="true">${ICONS[a.icon]}</svg><b>${a.name}</b>`;
      b.onclick = () => {
        audio.unlock();
        audio.click();
        if (this.choice.arena !== a.id) {
          this.choice.arena = a.id;
          game.loadArena(a.id);
          game.showMenuBackdrop();
        }
        this.refreshMenu();
      };
      arenas.append(b);
    }
    const blurb = document.createElement('p');
    blurb.id = 'arena-blurb';
    arenas.after(blurb);

    $('play').onclick = () => {
      audio.unlock();
      audio.click();
      this.startFromMenu();
    };
    $('btn-settings').onclick = () => { audio.click(); $('settings').hidden = false; };
    $('btn-close-settings').onclick = () => { audio.click(); $('settings').hidden = true; };
    $('btn-help').onclick = () => { audio.click(); $('help').hidden = false; };
    $('btn-close-help').onclick = () => { audio.click(); $('help').hidden = true; };
    $('btn-recentre').onclick = () => { game.rig.recentre(); $('settings').hidden = true; };
    $('btn-quit').onclick = () => { $('settings').hidden = true; this.toMenu(); };
    $('btn-reset').onclick = () => { audio.click(); game.resetArena(); };
    $('btn-arena').onclick = () => {
      audio.click();
      const i = ARENAS.findIndex((a) => a.id === game.arena.id);
      game.switchArena(ARENAS[(i + 1) % ARENAS.length].id);
    };
    $('btn-again').onclick = () => { $('summary').hidden = true; this.startFromMenu(); };
    $('btn-menu').onclick = () => { $('summary').hidden = true; this.toMenu(); };
    for (const id of ['settings', 'help']) {
      $(id).addEventListener('pointerdown', (e) => { if (e.target === $(id)) $(id).hidden = true; });
    }

    $('vol-sfx').value = Math.round(audio.sfxVolume * 100);
    $('vol-music').value = Math.round(audio.musicVolume * 100);
    const vol = () => audio.setVolumes($('vol-sfx').value / 100, $('vol-music').value / 100);
    $('vol-sfx').oninput = vol;
    $('vol-music').oninput = vol;
    $('vol-sfx').onchange = () => { audio.unlock(); audio.collect(0); };
    $('quality').value = stage.quality;
    $('quality').onchange = () => { stage.autoDowngrade = false; stage.setQuality($('quality').value); };
    stage.onQualityChange = (q, auto) => {
      $('quality').value = q;
      if (auto) this.toast('Graphics lowered to keep things smooth');
    };
    $('opt-slowmo').onchange = () => { game.settings.slowmo = $('opt-slowmo').checked; };
    $('opt-shake').onchange = () => { game.settings.shake = $('opt-shake').checked; };

    const loft = $('loft');
    loft.oninput = () => game.setLoft((loft.value * Math.PI) / 180, true);
    this.refreshMenu();
  }

  refreshMenu() {
    for (const b of $('mode-list').children) b.setAttribute('aria-checked', b.dataset.id === this.choice.mode);
    for (const b of $('arena-list').children) b.setAttribute('aria-checked', b.dataset.id === this.choice.arena);
    $('arena-blurb').textContent = ARENAS.find((a) => a.id === this.choice.arena).blurb;
  }

  showMenu() {
    $('menu').hidden = false;
    $('hud').hidden = true;
    $('summary').hidden = true;
    if (this.game.arena?.id !== this.choice.arena) this.game.loadArena(this.choice.arena);
    this.game.showMenuBackdrop();
    this.refreshMenu();
  }

  toMenu() {
    this.game.quitToMenu();
    this.showMenu();
  }

  startFromMenu() {
    const names = [$('name-0').value.trim(), $('name-1').value.trim()];
    try {
      localStorage.setItem('brickroll.menu', JSON.stringify({ ...this.choice, names }));
    } catch { /* storage unavailable */ }
    $('menu').hidden = true;
    this.game.startMatch({ mode: this.choice.mode, arenaId: this.choice.arena, names });
  }

  // --- HUD ----------------------------------------------------------------

  startMatch(match, arena) {
    $('hud').hidden = false;
    $('hud').classList.remove('flight');
    this.shown = [match.players[0].score, match.players[1].score];
    for (const i of [0, 1]) $(`card-${i}`).querySelector('.pname').textContent = match.players[i].name;
    $('status-title').textContent = arena.name;
    const sandbox = match.mode === 'sandbox';
    $('btn-reset').hidden = !sandbox;
    $('btn-arena').hidden = !sandbox;
    $('banner').replaceChildren();
    this.bannerQueue = [];
    this.setLoft(this.game.aim.loft);
    this.tray(match, this.game.ballType);
    this.status(match);
    if (!this.hints.aim) this.hint('Drag back from the ball to aim. Let go to launch.');
  }

  status(match) {
    const sub = $('status-sub');
    if (match.mode === 'versus') sub.textContent = 'Most treasure wins';
    else if (match.mode === 'coop') sub.textContent = `Team ${match.teamScore} · ${match.sharedShots} ${match.sharedShots === 1 ? 'shot' : 'shots'} left`;
    else sub.textContent = 'Sandbox · unlimited shots';
    for (const i of [0, 1]) {
      const card = $(`card-${i}`);
      card.classList.toggle('active', match.current === i && !match.over);
      const el = card.querySelector('.pshots');
      if (match.mode === 'versus') {
        const n = match.players[i].shots;
        el.textContent = `${n} ${n === 1 ? 'shot' : 'shots'} left`;
      } else el.textContent = match.mode === 'coop' ? 'Teammate' : 'Free play';
    }
  }

  turn(match, first = false) {
    $('hud').classList.remove('flight');
    this.status(match);
    this.tray(match, this.game.ballType);
    const p = match.active;
    const el = document.createElement('div');
    el.className = `t p${p.index}`;
    el.textContent = first ? `${p.name} goes first` : `${p.name}, your turn`;
    $('turncard').replaceChildren(el);
    el.addEventListener('animationend', () => el.remove());
  }

  flight() {
    $('hud').classList.add('flight');
    $('hint').textContent = '';
    $('hint').classList.remove('stay');
  }

  // Builds the row of ball chips. flash: a ball id to animate as newly won.
  tray(match, selected, flash) {
    const tray = $('tray');
    const have = BALL_ORDER.filter((b) => match.ballCount(b) > 0);
    this.trayOrder = have;
    tray.replaceChildren(...have.map((id) => {
      const d = BALLS[id];
      const n = match.ballCount(id);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `ballchip${flash === id ? ' new' : ''}`;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', id === selected);
      b.title = d.hint;
      b.innerHTML = `<span class="sw" style="background:${ballSwatch(id)}"></span>${d.name}${Number.isFinite(n) ? `<span class="n">${n}</span>` : ''}`;
      b.onclick = () => this.game.selectBall(id);
      return b;
    }));
    const d = BALLS[selected];
    $('ballinfo').innerHTML = `<b>${d.name} ball.</b> ${d.hint}`;
    tray.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  selectIndex(i) {
    const id = this.trayOrder[i];
    if (id) this.game.selectBall(id);
  }

  setLoft(rad) {
    const deg = Math.round((rad * 180) / Math.PI);
    $('loft').value = deg;
    $('loft-out').textContent = `${deg}°`;
  }

  hint(text) {
    const h = $('hint');
    h.textContent = text;
    h.classList.add('stay');
  }

  hintDone(key) {
    if (this.hints[key]) return;
    this.hints[key] = true;
    if (key === 'aim') $('hint').textContent = '';
  }

  // Screen-space centre of a player's score card, in normalised device coords.
  cardNDC(i) {
    const r = $(`card-${i}`).getBoundingClientRect();
    return { x: ((r.left + r.width / 2) / innerWidth) * 2 - 1, y: -(((r.top + r.height * 0.6) / innerHeight) * 2 - 1) };
  }

  bump(i) {
    const c = $(`card-${i}`);
    c.classList.remove('bump');
    void c.offsetWidth;
    c.classList.add('bump');
  }

  floatAt(pos, text, cls, stage) {
    _p.copy(pos).project(stage.camera);
    if (_p.z > 1) return;
    const el = document.createElement('div');
    el.className = `float ${cls ?? ''}`;
    el.textContent = text;
    const jitter = () => (Math.random() - 0.5) * 26;
    el.style.left = `${(_p.x * 0.5 + 0.5) * innerWidth + jitter()}px`;
    el.style.top = `${(-_p.y * 0.5 + 0.5) * innerHeight + jitter()}px`;
    const box = $('floats');
    if (box.childElementCount > 40) box.firstElementChild.remove();
    box.append(el);
    el.addEventListener('animationend', () => el.remove());
  }

  banner(text, tone = 'small') {
    if (this.bannerQueue.some((b) => b.text === text) || this.lastBanner === text && this.bannerBusy > 0.6) return;
    if (this.bannerQueue.length >= 3) {
      // Keep the most exciting news when a lot happens at once.
      const drop = this.bannerQueue.findIndex((b) => b.tone === 'small');
      if (drop >= 0) this.bannerQueue.splice(drop, 1);
      else if (tone !== 'big') return;
    }
    this.bannerQueue.push({ text, tone });
  }

  shotResult(points, mult) {
    if (points > 0) this.banner(mult > 1 ? `+${points} (doubled!)` : `+${points}`, 'small');
  }

  toast(text) {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
  }

  summary(match, titles, arena, cleared) {
    $('hud').classList.remove('flight');
    this.status(match);
    const [a, b] = match.players;
    const w = match.winner();
    let eyebrow = `${MODES[match.mode].name} · ${arena.name}`;
    let title, sub;
    if (match.mode === 'coop') {
      const pct = Math.round((match.teamScore / Math.max(1, this.game.world.totalValue)) * 100);
      title = `Team haul: ${match.teamScore}`;
      sub = cleared ? 'You emptied the whole arena together. Nothing left to find!'
        : pct >= 70 ? `A brilliant team effort: about ${pct}% of the treasure found.`
        : pct >= 40 ? `Nice teamwork: about ${pct}% of the treasure found. There is more hiding in there.`
        : `About ${pct}% of the treasure found. The arena still has plenty of secrets.`;
    } else if (w) {
      const gap = Math.abs(a.score - b.score);
      title = `${w.name} wins!`;
      sub = gap <= 30 ? `Only ${gap} points in it. That could have gone either way.` : `${w === a ? b.name : a.name} kept it lively right to the end.`;
    } else {
      title = "It's a tie!";
      sub = 'Perfectly matched. Rematch?';
    }
    if (cleared && match.mode !== 'coop') sub += ' The arena was picked completely clean.';
    $('sum-eyebrow').textContent = eyebrow;
    $('sum-title').textContent = title;
    $('sum-sub').textContent = sub;
    $('sum-players').replaceChildren(...match.players.map((p, i) => {
      const el = document.createElement('div');
      el.className = `sum-player p${i}`;
      const who = document.createElement('div');
      who.className = 'who';
      const nm = document.createElement('b');
      nm.textContent = p.name;
      const sc = document.createElement('span');
      sc.textContent = p.score;
      who.append(nm, sc);
      el.append(who);
      for (const t of titles[i].slice(0, 3)) {
        const badge = document.createElement('div');
        badge.className = 'title-badge';
        const tb = document.createElement('b');
        tb.textContent = t.label;
        const ts = document.createElement('small');
        ts.textContent = t.desc;
        badge.append(tb, ts);
        el.append(badge);
      }
      return el;
    }));
    const moments = match.players.flatMap((p) => p.stats.moments.slice(-2).map((m) => `${p.name}: ${m}`));
    $('sum-moments').textContent = moments.length ? `Moments to remember: ${moments.join(' · ')}` : '';
    setTimeout(() => { $('summary').hidden = false; }, 1100);
  }

  // Called every frame by the game loop.
  frame(dt, game) {
    const m = game.match;
    if (!m) return;
    for (const i of [0, 1]) {
      const target = m.players[i].score;
      if (this.shown[i] !== target) {
        const d = target - this.shown[i];
        this.shown[i] += Math.sign(d) * Math.max(1, Math.ceil(Math.abs(d) * dt * 6));
        if (Math.sign(target - this.shown[i]) !== Math.sign(d)) this.shown[i] = target;
        $(`card-${i}`).querySelector('.pscore').textContent = this.shown[i];
        if (m.mode === 'coop') this.status(m);
      }
    }
    const power = $('power');
    power.classList.toggle('on', game.aim.dragging && game.phase === 'aim');
    power.firstElementChild.style.width = `${Math.round(game.aim.power * 100)}%`;

    this.bannerBusy -= dt;
    if (this.bannerBusy <= 0 && this.bannerQueue.length) {
      const b = this.bannerQueue.shift();
      const el = document.createElement('div');
      el.className = `b ${b.tone}`;
      el.textContent = b.text;
      $('banner').append(el);
      el.addEventListener('animationend', () => el.remove());
      this.lastBanner = b.text;
      this.bannerBusy = b.tone === 'small' ? 0.75 : 1.15;
    }
  }
}
