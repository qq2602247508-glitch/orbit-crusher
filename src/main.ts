import './style.css';
import { GameEngine, type HudSnapshot, type RunSummary } from './game/engine';
import { formatNum } from './game/format';
import {
  countAffordableSkills,
  getPendingPrestigeDarkMatter,
  getSkillCost,
  getSkillLevel,
  isSkillUnlocked,
  SKILL_MAP,
  SKILLS,
} from './game/skills';
import { SoundEngine } from './game/sound';
import { createDefaultState, parseSaveState, serializeSaveState, type SaveState } from './game/state';
import { PlatformAdapter } from './platform/PlatformAdapter';

type Screen = 'title' | 'playing' | 'summary' | 'tree';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiLayer = document.getElementById('ui-layer') as HTMLDivElement;

const platform = new PlatformAdapter();
const sound = new SoundEngine();
sound.setEnabled(platform.isAudioEnabled());

let state: SaveState = createDefaultState();
let screen: Screen = 'title';
let lastSummary: RunSummary | null = null;
let rewardClaimedThisRun = false;
let selectedSkillId = 'beam_power';
let toastTimer = 0;

// Skill tree pan/zoom state
let treePan = { x: 0, y: 0, dragging: false, startX: 0, startY: 0, origX: 0, origY: 0 };

// Live HUD element references during play
let hudEls: {
  shards: HTMLElement;
  combo: HTMLElement;
  timerText: HTMLElement;
  timerFill: HTMLElement;
  hint: HTMLElement;
} | null = null;

function showToast(msg: string): void {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.remove(), 2200);
}

function saveProgress(): void {
  void platform.saveData(serializeSaveState(state));
}

const engine = new GameEngine(canvas, sound, {
  onFirstFrame: () => {
    platform.notifyFirstFrameReady();
  },
  onHudUpdate: (hud: HudSnapshot) => {
    if (screen !== 'playing' || !hudEls) return;
    hudEls.shards.textContent = `💎 ${formatNum(state.shards + hud.runShards)}`;
    hudEls.timerText.textContent = `${hud.timeLeft.toFixed(1)}s`;
    const pct = Math.max(0, Math.min(100, (hud.timeLeft / hud.duration) * 100));
    hudEls.timerFill.style.width = `${pct}%`;

    const urgent = hud.timeLeft <= 4;
    hudEls.timerText.classList.toggle('urgent', urgent);
    hudEls.timerFill.classList.toggle('urgent', urgent);

    if (hud.combo >= 3) {
      hudEls.combo.style.display = 'inline-flex';
      hudEls.combo.textContent = `🔥 ${hud.combo}x (${hud.comboMult.toFixed(2)}x)`;
    } else {
      hudEls.combo.style.display = 'none';
    }

    if (hud.duration - hud.timeLeft > 4.2 && hudEls.hint.style.opacity !== '0') {
      hudEls.hint.style.opacity = '0';
    }
  },
  onRunEnd: (summary: RunSummary) => {
    platform.notifyGameplayStop();
    lastSummary = summary;
    rewardClaimedThisRun = false;
    state.shards += summary.shardsEarned;
    state.lifetimeShards += summary.shardsEarned;
    state.darkMatter += summary.darkMatterEarned;
    state.runsCompleted += 1;
    state.totalShattered += summary.crystalsShattered;
    if (summary.shardsEarned > state.bestRunShards) {
      state.bestRunShards = summary.shardsEarned;
      void platform.sendScore(state.bestRunShards);
    }
    saveProgress();
    screen = 'summary';
    renderUI();
  },
});

platform.onAudioChange((enabled) => {
  sound.setEnabled(enabled);
  const muteBtn = document.getElementById('btn-mute');
  if (muteBtn) muteBtn.textContent = enabled ? '🔊' : '🔇';
});

platform.onPause(() => {
  engine.setPaused(true);
  sound.pause();
});

platform.onResume(() => {
  engine.setPaused(false);
  sound.resume();
});

function startNewRun(): void {
  sound.unlock();
  screen = 'playing';
  renderUI();
  platform.notifyGameplayStart();
  engine.startRun(state);
}

function openTree(): void {
  sound.unlock();
  engine.stopToAmbient();
  treePan.x = 0;
  treePan.y = 0;
  // Auto-select first affordable skill for convenience
  const affordable = SKILLS.find((s) => {
    const lv = getSkillLevel(state, s.id);
    return lv < s.maxLevel && isSkillUnlocked(state, s) && state.shards >= getSkillCost(s, lv);
  });
  if (affordable) selectedSkillId = affordable.id;
  screen = 'tree';
  renderUI();
}

function toggleMute(): void {
  const next = !platform.isAudioEnabled();
  platform.setLocalAudioEnabled(next);
  sound.setEnabled(next);
  if (next) sound.unlock();
}

function buySkill(id: string): void {
  const skill = SKILL_MAP.get(id);
  if (!skill) return;
  const lvl = getSkillLevel(state, id);
  if (lvl >= skill.maxLevel) return;
  if (!isSkillUnlocked(state, skill)) return;
  const cost = getSkillCost(skill, lvl);
  if (state.shards < cost) return;

  state.shards -= cost;
  state.skills[id] = lvl + 1;
  sound.playUpgrade();
  saveProgress();
  renderUI();
}

function triggerPrestige(): void {
  const gain = getPendingPrestigeDarkMatter(state);
  if (gain <= 0) return;
  state.darkMatter += gain;
  state.prestigeCount += gain;
  state.shards = 0;
  state.skills = {};
  sound.playRunEnd();
  saveProgress();
  showToast(`🌌 Supernova! +${gain} Dark Matter (All Power +${gain * 50}%)`);
  renderUI();
}

function renderTitle(): void {
  const hasProgress = state.runsCompleted > 0;
  uiLayer.innerHTML = `
    <div class="overlay-center">
      <div class="card">
        <div class="brand-badge">Active Incremental Arcade</div>
        <h1 class="title-hero">ORBIT CRUSHER</h1>
        <p class="subtitle">
          Sweep across neon crystal fields in explosive 20-second runs, shatter megalith cores, and evolve your constellation tech tree.
        </p>
        ${
          hasProgress
            ? `<div class="stats-grid">
                <div class="stat-box">
                  <span class="stat-label">Shards</span>
                  <span class="stat-value cyan">💎 ${formatNum(state.shards)}</span>
                </div>
                <div class="stat-box">
                  <span class="stat-label">Best Run</span>
                  <span class="stat-value gold">${formatNum(state.bestRunShards)}</span>
                </div>
              </div>`
            : ''
        }
        <div class="btn-row">
          <button id="btn-start-run" class="btn btn-primary">
            ▶ ${hasProgress ? 'LAUNCH RUN' : 'PLAY NOW'}
          </button>
          ${
            hasProgress
              ? `<button id="btn-open-tree" class="btn btn-ghost">✦ CONSTELLATION TREE</button>`
              : ''
          }
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-start-run')?.addEventListener('click', startNewRun);
  document.getElementById('btn-open-tree')?.addEventListener('click', openTree);
}

function renderPlayingHud(): void {
  const audioIcon = platform.isAudioEnabled() ? '🔊' : '🔇';
  uiLayer.innerHTML = `
    <div class="hud-top">
      <div class="hud-group">
        <div id="hud-shards" class="pill pill-shards">💎 ${formatNum(state.shards)}</div>
        ${state.darkMatter > 0 ? `<div class="pill pill-dark">🌌 ${formatNum(state.darkMatter)}</div>` : ''}
        <div id="hud-combo" class="pill pill-combo" style="display:none">🔥 0x</div>
      </div>
      <div class="hud-group">
        <button id="btn-mute" class="pill pill-btn" title="Toggle Audio">${audioIcon}</button>
      </div>
    </div>
    <div class="timer-wrap">
      <div id="hud-timer-text" class="timer-text">20.0s</div>
      <div class="timer-bar-bg">
        <div id="hud-timer-fill" class="timer-bar-fill"></div>
      </div>
    </div>
    <div id="hud-hint" class="run-hint" style="opacity:${state.runsCompleted === 0 ? '1' : '0'}">
      Move cursor or drag anywhere to shatter crystals
    </div>
  `;

  hudEls = {
    shards: document.getElementById('hud-shards')!,
    combo: document.getElementById('hud-combo')!,
    timerText: document.getElementById('hud-timer-text')!,
    timerFill: document.getElementById('hud-timer-fill')!,
    hint: document.getElementById('hud-hint')!,
  };

  document.getElementById('btn-mute')?.addEventListener('click', toggleMute);
}

function renderSummary(): void {
  const s = lastSummary ?? {
    shardsEarned: 0,
    darkMatterEarned: 0,
    crystalsShattered: 0,
    maxCombo: 0,
    bossesKilled: 0,
  };
  const affordable = countAffordableSkills(state);
  const canReward = !rewardClaimedThisRun && s.shardsEarned > 0;

  uiLayer.innerHTML = `
    <div class="overlay-center">
      <div class="card">
        <div class="brand-badge">Run #${state.runsCompleted} Complete</div>
        <h2 class="title-hero" style="font-size:32px">+${formatNum(s.shardsEarned)} SHARDS</h2>
        <div class="stats-grid">
          <div class="stat-box">
            <span class="stat-label">Total Bank</span>
            <span class="stat-value cyan">💎 ${formatNum(state.shards)}</span>
          </div>
          <div class="stat-box">
            <span class="stat-label">Shattered</span>
            <span class="stat-value emerald">${formatNum(s.crystalsShattered)}</span>
          </div>
          <div class="stat-box">
            <span class="stat-label">Max Combo</span>
            <span class="stat-value gold">${s.maxCombo}x</span>
          </div>
          <div class="stat-box">
            <span class="stat-label">Dark Matter</span>
            <span class="stat-value violet">🌌 ${formatNum(state.darkMatter)}${s.darkMatterEarned > 0 ? ` (+${s.darkMatterEarned})` : ''}</span>
          </div>
        </div>
        <div class="btn-row">
          ${
            canReward
              ? `<button id="btn-double-ad" class="btn btn-gold">
                  ▶ 2× RUN SHARDS (+${formatNum(s.shardsEarned)}) • AD BOOST
                </button>`
              : ''
          }
          <button id="btn-to-tree" class="btn btn-primary">
            ✦ SKILL TREE ${affordable > 0 ? `(${affordable} READY!)` : ''}
          </button>
          <button id="btn-replay" class="btn btn-ghost">↻ LAUNCH NEXT RUN</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-double-ad')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = 'ACTIVATING BOOST...';
    const ok = await platform.requestRewardedAd('double_run_shards');
    if (ok && lastSummary && !rewardClaimedThisRun) {
      rewardClaimedThisRun = true;
      const bonus = lastSummary.shardsEarned;
      state.shards += bonus;
      state.lifetimeShards += bonus;
      lastSummary.shardsEarned *= 2;
      if (lastSummary.shardsEarned > state.bestRunShards) {
        state.bestRunShards = lastSummary.shardsEarned;
        void platform.sendScore(state.bestRunShards);
      }
      sound.playUpgrade();
      saveProgress();
      showToast(`⚡ Boosted! +${formatNum(bonus)} Bonus Shards`);
    }
    renderUI();
  });

  document.getElementById('btn-to-tree')?.addEventListener('click', openTree);
  document.getElementById('btn-replay')?.addEventListener('click', startNewRun);
}

function getTreeScale(): number {
  const availW = window.innerWidth - 28;
  const availH = window.innerHeight - 190;
  return Math.max(0.46, Math.min(1.08, Math.min(availW / 880, availH / 580)));
}

function renderTree(): void {
  const audioIcon = platform.isAudioEnabled() ? '🔊' : '🔇';
  const selected = SKILL_MAP.get(selectedSkillId) ?? SKILLS[0];
  const selLvl = getSkillLevel(state, selected.id);
  const selUnlocked = isSkillUnlocked(state, selected);
  const selMaxed = selLvl >= selected.maxLevel;
  const selCost = getSkillCost(selected, selLvl);
  const selCanBuy = selUnlocked && !selMaxed && state.shards >= selCost;
  const pendingDM = getPendingPrestigeDarkMatter(state);
  const scale = getTreeScale();

  const linesSvg = SKILLS.filter((s) => s.requires)
    .map((s) => {
      const parent = SKILL_MAP.get(s.requires!)!;
      const unlocked = isSkillUnlocked(state, s);
      const owned = getSkillLevel(state, s.id) > 0;
      const stroke = owned ? '#4dffb8' : unlocked ? '#5ce8ff' : 'rgba(143,163,199,0.22)';
      const width = owned ? 3.5 : unlocked ? 2.4 : 1.5;
      return `<line x1="${parent.x}" y1="${parent.y}" x2="${s.x}" y2="${s.y}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" />`;
    })
    .join('');

  const nodesHtml = SKILLS.map((s) => {
    const lvl = getSkillLevel(state, s.id);
    const unlocked = isSkillUnlocked(state, s);
    const maxed = lvl >= s.maxLevel;
    const cost = getSkillCost(s, lvl);
    const affordable = unlocked && !maxed && state.shards >= cost;
    const cls = [
      'skill-node',
      !unlocked ? 'locked' : maxed ? 'maxed' : affordable ? 'affordable' : 'available',
      s.id === selected.id ? 'selected' : '',
    ].join(' ');
    const badgeText = maxed ? 'MAX' : unlocked ? `💎 ${formatNum(cost)}` : '🔒';

    return `
      <button
        class="${cls}"
        data-skill-id="${s.id}"
        style="left:${s.x}px;top:${s.y}px"
        title="${s.name}"
      >
        <span class="node-icon">${s.icon}</span>
        <span class="node-name">${s.name}</span>
        <span class="node-lvl">${lvl}/${s.maxLevel}</span>
        <span class="node-cost-badge">${badgeText}</span>
      </button>
    `;
  }).join('');

  uiLayer.innerHTML = `
    <div class="tree-screen">
      <div class="tree-header">
        <div class="tree-title-wrap">
          <span class="tree-title">✦ Constellation Tree</span>
          <div class="pill pill-shards">💎 ${formatNum(state.shards)}</div>
          ${
            state.darkMatter > 0
              ? `<div class="pill pill-dark">🌌 ${formatNum(state.darkMatter)} (+${state.darkMatter * 50}%)</div>`
              : ''
          }
        </div>
        <div class="hud-group">
          ${
            pendingDM > 0
              ? `<button id="btn-prestige" class="pill pill-btn" style="border-color:#c99bff;color:#e0b8ff">🌌 SUPERNOVA (+${pendingDM})</button>`
              : ''
          }
          <button id="btn-mute" class="pill pill-btn">${audioIcon}</button>
        </div>
      </div>

      <div id="tree-viewport" class="tree-viewport">
        <div
          id="tree-canvas-wrap"
          class="tree-canvas-wrap"
          style="transform: translate(calc(-50% + ${treePan.x}px), calc(-50% + ${treePan.y}px)) scale(${scale});"
        >
          <svg class="tree-lines" viewBox="0 0 920 620">${linesSvg}</svg>
          ${nodesHtml}
        </div>
      </div>

      <div class="tree-footer">
        <div class="inspector-info">
          <div class="inspector-head">
            <span>${selected.icon} ${selected.name}</span>
            <span style="color:var(--cyan);font-size:13px">Lv.${selLvl}/${selected.maxLevel}</span>
          </div>
          <div class="inspector-desc">
            ${
              selUnlocked
                ? selected.describe(selLvl)
                : `Unlock "${SKILL_MAP.get(selected.requires!)?.name}" Lv.1 first.`
            }
          </div>
        </div>
        <div class="inspector-actions">
          <button id="btn-buy-skill" class="btn btn-compact ${selCanBuy ? 'btn-gold' : 'btn-ghost'}" ${
            selCanBuy ? '' : 'disabled'
          }>
            ${selMaxed ? '★ MAXED' : selUnlocked ? `UPGRADE • 💎 ${formatNum(selCost)}` : 'LOCKED'}
          </button>
          <button id="btn-launch-run" class="btn btn-compact btn-primary">▶ LAUNCH RUN</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-mute')?.addEventListener('click', toggleMute);
  document.getElementById('btn-launch-run')?.addEventListener('click', startNewRun);
  document.getElementById('btn-buy-skill')?.addEventListener('click', () => buySkill(selected.id));
  document.getElementById('btn-prestige')?.addEventListener('click', triggerPrestige);

  // Node clicks: select, or tap again to quick-buy if already selected and affordable
  uiLayer.querySelectorAll<HTMLButtonElement>('.skill-node').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.skillId!;
      if (id === selectedSkillId) {
        const s = SKILL_MAP.get(id)!;
        const lv = getSkillLevel(state, id);
        if (lv < s.maxLevel && isSkillUnlocked(state, s) && state.shards >= getSkillCost(s, lv)) {
          buySkill(id);
          return;
        }
      }
      selectedSkillId = id;
      renderUI();
    });
  });

  // Drag-to-pan on tree viewport
  const viewport = document.getElementById('tree-viewport');
  const wrap = document.getElementById('tree-canvas-wrap');
  if (viewport && wrap) {
    viewport.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.skill-node')) return;
      treePan.dragging = true;
      treePan.startX = e.clientX;
      treePan.startY = e.clientY;
      treePan.origX = treePan.x;
      treePan.origY = treePan.y;
    });
    viewport.addEventListener('pointermove', (e) => {
      if (!treePan.dragging) return;
      treePan.x = Math.max(-280, Math.min(280, treePan.origX + (e.clientX - treePan.startX)));
      treePan.y = Math.max(-220, Math.min(220, treePan.origY + (e.clientY - treePan.startY)));
      wrap.style.transform = `translate(calc(-50% + ${treePan.x}px), calc(-50% + ${treePan.y}px)) scale(${getTreeScale()})`;
    });
    const endDrag = () => {
      treePan.dragging = false;
    };
    viewport.addEventListener('pointerup', endDrag);
    viewport.addEventListener('pointercancel', endDrag);
  }
}

function renderUI(): void {
  hudEls = null;
  if (screen === 'title') renderTitle();
  else if (screen === 'playing') renderPlayingHud();
  else if (screen === 'summary') renderSummary();
  else if (screen === 'tree') renderTree();
}

window.addEventListener('resize', () => {
  if (screen === 'tree') renderUI();
});

// Boot sequence strictly following YouTube Playables SDK lifecycle:
// 1. Start rendering canvas (calls firstFrameReady on frame 1)
// 2. Await cloud/local save loadData() before enabling any saveData()
// 3. Call gameReady()
async function boot(): Promise<void> {
  engine.startLoop();
  const raw = await platform.loadData();
  state = parseSaveState(raw);
  renderUI();
  platform.notifyGameReady();
}

void boot();
