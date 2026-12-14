import { formatNum } from './format';
import { computePlayerStats, type PlayerStats } from './skills';
import type { SoundEngine } from './sound';
import type { SaveState } from './state';

type CrystalKind = 'cyan' | 'magenta' | 'gold' | 'boss';

interface Star {
  x: number;
  y: number;
  r: number;
  alpha: number;
  speed: number;
}

interface Crystal {
  id: number;
  kind: CrystalKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  sides: number;
  angle: number;
  spin: number;
  hp: number;
  maxHp: number;
  value: number;
  hitFlash: number;
  color: string;
  glow: string;
}

interface ShardOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  color: string;
  age: number;
  isDarkMatter: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface LightningBolt {
  points: { x: number; y: number }[];
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface BeamVisual {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
}

export interface RunSummary {
  shardsEarned: number;
  darkMatterEarned: number;
  crystalsShattered: number;
  maxCombo: number;
  bossesKilled: number;
}

export interface HudSnapshot {
  timeLeft: number;
  duration: number;
  runShards: number;
  runDarkMatter: number;
  combo: number;
  comboMult: number;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sound: SoundEngine;
  private width = 960;
  private height = 640;
  private dpr = 1;

  private stars: Star[] = [];
  private crystals: Crystal[] = [];
  private shards: ShardOrb[] = [];
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private bolts: LightningBolt[] = [];
  private floats: FloatingText[] = [];
  private beams: BeamVisual[] = [];

  private nextCrystalId = 1;
  private running = false;
  private paused = false;
  private rafId = 0;
  private lastTs = 0;
  private firstFrameSent = false;

  private pointer = { x: 480, y: 320, targetX: 480, targetY: 320, active: false, isTouch: false };
  private stats!: PlayerStats;

  private timeLeft = 20;
  private runDuration = 20;
  private runElapsed = 0;
  private spawnAccum = 0;
  private damageTickAccum = 0;
  private gravityAccum = 0;
  private droneAngle = 0;
  private bossesSpawned = 0;
  private lastCountdownInt = 4;

  private runShards = 0;
  private runDarkMatter = 0;
  private crystalsShattered = 0;
  private bossesKilled = 0;
  private combo = 0;
  private maxCombo = 0;
  private comboTimer = 0;
  private shake = 0;

  private onFirstFrame: () => void;
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onRunEnd: (summary: RunSummary) => void;
  private hudEmitAccum = 0;

  constructor(
    canvas: HTMLCanvasElement,
    sound: SoundEngine,
    callbacks: {
      onFirstFrame: () => void;
      onHudUpdate: (hud: HudSnapshot) => void;
      onRunEnd: (summary: RunSummary) => void;
    }
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not initialize 2D canvas context');
    this.ctx = context;
    this.sound = sound;
    this.onFirstFrame = callbacks.onFirstFrame;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onRunEnd = callbacks.onRunEnd;

    this.resize();
    this.initStars();
    this.spawnAmbientField();
    this.bindInput();
    window.addEventListener('resize', () => this.resize());
  }

  public startLoop(): void {
    this.lastTs = performance.now();
    const tick = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      if (!this.paused) {
        this.update(dt);
      }
      this.render();
      if (!this.firstFrameSent) {
        this.firstFrameSent = true;
        this.onFirstFrame();
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.lastTs = performance.now();
    }
  }

  public isRunning(): boolean {
    return this.running;
  }

  public startRun(state: SaveState): void {
    this.stats = computePlayerStats(state);
    this.running = true;
    this.timeLeft = this.stats.runDuration;
    this.runDuration = this.stats.runDuration;
    this.runElapsed = 0;
    this.spawnAccum = 0;
    this.damageTickAccum = 0;
    this.gravityAccum = 0;
    this.bossesSpawned = 0;
    this.lastCountdownInt = 4;

    this.runShards = 0;
    this.runDarkMatter = 0;
    this.crystalsShattered = 0;
    this.bossesKilled = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.shake = 0;

    this.crystals = [];
    this.shards = [];
    this.particles = [];
    this.shockwaves = [];
    this.bolts = [];
    this.floats = [];
    this.beams = [];

    this.pointer.x = this.width * 0.5;
    this.pointer.y = this.height * 0.52;
    this.pointer.targetX = this.pointer.x;
    this.pointer.targetY = this.pointer.y;

    // Immediate lush arena population so player gets instant gratification in 0.5s
    const initialCount = Math.min(this.stats.maxCrystals, 22);
    for (let i = 0; i < initialCount; i++) {
      this.spawnCrystal(true);
    }

    this.emitHud();
  }

  public stopToAmbient(): void {
    this.running = false;
    this.beams = [];
    this.shards = [];
    this.floats = [];
    if (this.crystals.length < 12) {
      this.spawnAmbientField();
    }
  }

  private resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private initStars(): void {
    this.stars = [];
    for (let i = 0; i < 85; i++) {
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        r: 0.7 + Math.random() * 1.6,
        alpha: 0.18 + Math.random() * 0.55,
        speed: 4 + Math.random() * 12,
      });
    }
  }

  private spawnAmbientField(): void {
    this.crystals = [];
    for (let i = 0; i < 16; i++) {
      this.crystals.push({
        id: this.nextCrystalId++,
        kind: i % 5 === 0 ? 'gold' : i % 3 === 0 ? 'magenta' : 'cyan',
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        vx: (Math.random() - 0.5) * 24,
        vy: (Math.random() - 0.5) * 24,
        radius: 14 + Math.random() * 14,
        sides: i % 3 === 0 ? 4 : 6,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 1.1,
        hp: 100,
        maxHp: 100,
        value: 5,
        hitFlash: 0,
        color: i % 5 === 0 ? '#ffd15c' : i % 3 === 0 ? '#ff4fd8' : '#5ce8ff',
        glow: i % 5 === 0 ? 'rgba(255,209,92,0.5)' : i % 3 === 0 ? 'rgba(255,79,216,0.45)' : 'rgba(92,232,255,0.45)',
      });
    }
  }

  private bindInput(): void {
    const updatePointer = (clientX: number, clientY: number, isTouch: boolean) => {
      const yOffset = isTouch ? -42 : 0; // Keep ring visible right above finger on mobile
      this.pointer.targetX = Math.max(24, Math.min(this.width - 24, clientX));
      this.pointer.targetY = Math.max(64, Math.min(this.height - 24, clientY + yOffset));
      this.pointer.active = true;
      this.pointer.isTouch = isTouch;
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.sound.unlock();
      updatePointer(e.clientX, e.clientY, e.pointerType === 'touch');
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.running) return;
      if (e.pointerType === 'touch' && e.buttons === 0) return;
      updatePointer(e.clientX, e.clientY, e.pointerType === 'touch');
    });
  }

  private spawnCrystal(allowNearCenter = false, forceKind?: CrystalKind): void {
    const padX = 48;
    const padTop = 94;
    const padBottom = 56;
    let x = padX + Math.random() * Math.max(40, this.width - padX * 2);
    let y = padTop + Math.random() * Math.max(40, this.height - padTop - padBottom);

    if (!allowNearCenter) {
      // Avoid popping directly on top of the cursor ring
      for (let attempt = 0; attempt < 5; attempt++) {
        const dx = x - this.pointer.x;
        const dy = y - this.pointer.y;
        if (dx * dx + dy * dy > 70 * 70) break;
        x = padX + Math.random() * Math.max(40, this.width - padX * 2);
        y = padTop + Math.random() * Math.max(40, this.height - padTop - padBottom);
      }
    }

    let kind: CrystalKind = forceKind ?? 'cyan';
    if (!forceKind) {
      const r = Math.random();
      if (r < this.stats.goldChance) {
        kind = 'gold';
      } else if (r < this.stats.goldChance + 0.28) {
        kind = 'magenta';
      } else {
        kind = 'cyan';
      }
    }

    const waveScale = 1 + this.runElapsed * 0.035;

    if (kind === 'boss') {
      const hp = 260 * waveScale * (1 + this.bossesSpawned * 0.55);
      this.crystals.push({
        id: this.nextCrystalId++,
        kind: 'boss',
        x,
        y,
        vx: (Math.random() - 0.5) * 18,
        vy: (Math.random() - 0.5) * 18,
        radius: 38,
        sides: 8,
        angle: 0,
        spin: 0.45,
        hp,
        maxHp: hp,
        value: Math.round(65 * this.stats.shardMult * (1 + this.bossesSpawned * 0.4)),
        hitFlash: 0,
        color: '#b47cff',
        glow: 'rgba(180,124,255,0.75)',
      });
      this.shockwaves.push({
        x,
        y,
        radius: 10,
        maxRadius: 90,
        color: '#b47cff',
        life: 0.5,
        maxLife: 0.5,
      });
      return;
    }

    const baseHp = kind === 'gold' ? 34 : kind === 'magenta' ? 20 : 9;
    const baseVal = kind === 'gold' ? 20 : kind === 'magenta' ? 8 : 4;
    const radius = kind === 'gold' ? 21 : kind === 'magenta' ? 18 : 13 + Math.random() * 4;
    const sides = kind === 'gold' ? 8 : kind === 'magenta' ? 4 : 6;
    const color = kind === 'gold' ? '#ffd15c' : kind === 'magenta' ? '#ff4fd8' : '#5ce8ff';
    const glow =
      kind === 'gold'
        ? 'rgba(255,209,92,0.6)'
        : kind === 'magenta'
          ? 'rgba(255,79,216,0.52)'
          : 'rgba(92,232,255,0.5)';

    this.crystals.push({
      id: this.nextCrystalId++,
      kind,
      x,
      y,
      vx: (Math.random() - 0.5) * 34,
      vy: (Math.random() - 0.5) * 34,
      radius,
      sides,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.8,
      hp: baseHp * waveScale,
      maxHp: baseHp * waveScale,
      value: Math.max(1, Math.round(baseVal * this.stats.shardMult)),
      hitFlash: 0,
      color,
      glow,
    });
  }

  private getComboMult(): number {
    return 1 + Math.min(1.5, Math.floor(this.combo / 8) * 0.12);
  }

  private update(dt: number): void {
    // Background stars drift
    for (const s of this.stars) {
      s.y += s.speed * dt;
      if (s.y > this.height + 4) {
        s.y = -4;
        s.x = Math.random() * this.width;
      }
    }

    // Damped shake decay
    if (this.shake > 0.05) {
      this.shake *= Math.pow(0.001, dt);
    } else {
      this.shake = 0;
    }

    if (!this.running) {
      // Gentle ambient motion
      for (const c of this.crystals) {
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.angle += c.spin * dt;
        if (c.x < 24 || c.x > this.width - 24) c.vx *= -1;
        if (c.y < 24 || c.y > this.height - 24) c.vy *= -1;
      }
      return;
    }

    // Active run timer
    this.timeLeft -= dt;
    this.runElapsed += dt;

    if (this.timeLeft <= 3.05 && this.timeLeft > 0) {
      const ceilSec = Math.ceil(this.timeLeft);
      if (ceilSec < this.lastCountdownInt && ceilSec >= 1) {
        this.lastCountdownInt = ceilSec;
        this.sound.playCountdown();
      }
    }

    if (this.timeLeft <= 0) {
      this.finishRun();
      return;
    }

    // Smooth cursor interpolation
    const follow = 1 - Math.exp(-24 * dt);
    this.pointer.x += (this.pointer.targetX - this.pointer.x) * follow;
    this.pointer.y += (this.pointer.targetY - this.pointer.y) * follow;

    // Combo decay
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
      }
    }

    // Spawning crystals
    this.spawnAccum += dt * this.stats.spawnRate;
    while (this.spawnAccum >= 1) {
      this.spawnAccum -= 1;
      if (this.crystals.length < this.stats.maxCrystals) {
        this.spawnCrystal(false);
      }
    }

    // Boss crystal spawn milestones
    if (this.stats.bossLevel > 0 && this.bossesSpawned < this.stats.bossLevel) {
      const interval = this.runDuration / (this.stats.bossLevel + 1);
      if (this.runElapsed >= interval * (this.bossesSpawned + 1)) {
        this.bossesSpawned++;
        this.spawnCrystal(false, 'boss');
      }
    }

    // Gravity pulse skill
    if (this.stats.gravityLevel > 0) {
      this.gravityAccum += dt;
      if (this.gravityAccum >= this.stats.gravityInterval) {
        this.gravityAccum = 0;
        const pullRadius = this.stats.cutterRadius * 2.55;
        this.shockwaves.push({
          x: this.pointer.x,
          y: this.pointer.y,
          radius: pullRadius,
          maxRadius: 20,
          color: '#a970ff',
          life: 0.36,
          maxLife: 0.36,
        });
        for (const c of this.crystals) {
          const dx = this.pointer.x - c.x;
          const dy = this.pointer.y - c.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 15 && dist < pullRadius) {
            const pull = (c.kind === 'boss' ? 90 : 210) * (1 - dist / pullRadius + 0.35);
            c.vx += (dx / dist) * pull;
            c.vy += (dy / dist) * pull;
          }
        }
      }
    }

    // Move crystals within arena bounds
    const padTop = 82;
    for (const c of this.crystals) {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vx *= Math.pow(0.75, dt);
      c.vy *= Math.pow(0.75, dt);
      // Keep minimum gentle drift
      const spd = Math.hypot(c.vx, c.vy);
      if (spd < 10) {
        c.vx += (Math.random() - 0.5) * 18 * dt;
        c.vy += (Math.random() - 0.5) * 18 * dt;
      }
      c.angle += c.spin * dt;
      if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt * 7);

      if (c.x < c.radius + 12) {
        c.x = c.radius + 12;
        c.vx = Math.abs(c.vx);
      } else if (c.x > this.width - c.radius - 12) {
        c.x = this.width - c.radius - 12;
        c.vx = -Math.abs(c.vx);
      }
      if (c.y < padTop + c.radius) {
        c.y = padTop + c.radius;
        c.vy = Math.abs(c.vy);
      } else if (c.y > this.height - c.radius - 18) {
        c.y = this.height - c.radius - 18;
        c.vy = -Math.abs(c.vy);
      }
    }

    // Find targets in cutter ring & orbit drones
    this.beams = [];
    this.droneAngle += dt * 2.1;

    const inRange: { crystal: Crystal; dist: number }[] = [];
    for (const c of this.crystals) {
      const dist = Math.hypot(c.x - this.pointer.x, c.y - this.pointer.y);
      if (dist <= this.stats.cutterRadius + c.radius) {
        inRange.push({ crystal: c, dist });
      }
    }
    inRange.sort((a, b) => a.dist - b.dist);
    const primaryTargets = inRange.slice(0, this.stats.beamCount).map((t) => t.crystal);

    for (const target of primaryTargets) {
      this.beams.push({
        x1: this.pointer.x,
        y1: this.pointer.y,
        x2: target.x,
        y2: target.y,
        color: '#5ce8ff',
        width: 3.4,
      });
    }

    // Orbit drones visually & logically lock onto nearby targets
    const droneTargets: { x: number; y: number; target: Crystal }[] = [];
    if (this.stats.droneCount > 0) {
      const orbitDist = this.stats.cutterRadius * 0.72;
      for (let i = 0; i < this.stats.droneCount; i++) {
        const a = this.droneAngle + (i * Math.PI * 2) / this.stats.droneCount;
        const dx = this.pointer.x + Math.cos(a) * orbitDist;
        const dy = this.pointer.y + Math.sin(a) * orbitDist;
        let best: Crystal | null = null;
        let bestD = 175;
        for (const c of this.crystals) {
          const d = Math.hypot(c.x - dx, c.y - dy);
          if (d < bestD) {
            bestD = d;
            best = c;
          }
        }
        if (best) {
          droneTargets.push({ x: dx, y: dy, target: best });
          this.beams.push({
            x1: dx,
            y1: dy,
            x2: best.x,
            y2: best.y,
            color: '#4dffb8',
            width: 2.2,
          });
        }
      }
    }

    // Discrete crisp damage ticks (10 ticks/sec) for punchy hits & readable floating numbers
    this.damageTickAccum += dt;
    const tickStep = 0.1;
    if (this.damageTickAccum >= tickStep) {
      this.damageTickAccum -= tickStep;
      const baseTickDmg = this.stats.beamDps * tickStep;

      for (const target of primaryTargets) {
        if (target.hp <= 0) continue;
        const isCrit = Math.random() < this.stats.critChance;
        const dmg = baseTickDmg * (isCrit ? this.stats.critMult : 1);
        this.damageCrystal(target, dmg, isCrit);

        if (this.stats.chainTargets > 0) {
          this.triggerChainArc(target, dmg * this.stats.chainDamageRatio);
        }
      }

      for (const dtItem of droneTargets) {
        if (dtItem.target.hp <= 0) continue;
        this.damageCrystal(dtItem.target, baseTickDmg * 0.55, false, true);
      }
    }

    // Update magnetic shard orbs
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.age += dt;
      const dx = this.pointer.x - s.x;
      const dy = this.pointer.y - s.y;
      const dist = Math.hypot(dx, dy);

      if (s.age > 0.12 && (dist < this.stats.magnetRadius || s.age > 0.75)) {
        const pull = 780 + s.age * 900;
        s.vx += (dx / Math.max(1, dist)) * pull * dt;
        s.vy += (dy / Math.max(1, dist)) * pull * dt;
        s.vx *= Math.pow(0.18, dt);
        s.vy *= Math.pow(0.18, dt);
      } else {
        s.vx *= Math.pow(0.12, dt);
        s.vy *= Math.pow(0.12, dt);
      }

      s.x += s.vx * dt;
      s.y += s.vy * dt;

      if (dist < 26) {
        if (s.isDarkMatter) {
          this.runDarkMatter += s.value;
          this.floats.push({
            x: this.pointer.x,
            y: this.pointer.y - 26,
            vy: -55,
            text: `+${s.value} DARK MATTER`,
            color: '#c99bff',
            scale: 1.25,
            life: 1.1,
            maxLife: 1.1,
          });
        } else {
          const gained = Math.max(1, Math.round(s.value * this.getComboMult()));
          this.runShards += gained;
        }
        this.sound.playPickup();
        this.shards.splice(i, 1);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.08, dt);
      p.vy *= Math.pow(0.08, dt);
    }

    // Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const progress = 1 - sw.life / sw.maxLife;
      sw.radius = sw.radius + (sw.maxRadius - sw.radius) * Math.min(1, progress * 0.45 + dt * 6);
    }

    // Update lightning bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      this.bolts[i].life -= dt;
      if (this.bolts[i].life <= 0) this.bolts.splice(i, 1);
    }

    // Update floating text
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.floats.splice(i, 1);
        continue;
      }
      f.y += f.vy * dt;
    }

    // Emit HUD snapshot ~15fps
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private damageCrystal(target: Crystal, dmg: number, isCrit: boolean, silent = false): void {
    target.hp -= dmg;
    target.hitFlash = 1;
    if (!silent) {
      this.sound.playHit(isCrit);
    }

    if (isCrit) {
      this.shake = Math.min(10, this.shake + 2.6);
      this.floats.push({
        x: target.x + (Math.random() - 0.5) * 16,
        y: target.y - target.radius,
        vy: -56,
        text: `${formatNum(dmg)}!`,
        color: '#ffd15c',
        scale: 1.18,
        life: 0.55,
        maxLife: 0.55,
      });
    }

    // Small hit sparks
    for (let i = 0; i < (isCrit ? 4 : 2); i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 110;
      this.particles.push({
        x: target.x,
        y: target.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: isCrit ? 3.2 : 2.1,
        color: isCrit ? '#ffd15c' : target.color,
        life: 0.25 + Math.random() * 0.15,
        maxLife: 0.4,
      });
    }

    if (target.hp <= 0) {
      this.shatterCrystal(target);
    }
  }

  private triggerChainArc(source: Crystal, arcDamage: number): void {
    const candidates = this.crystals
      .filter((c) => c.id !== source.id && c.hp > 0)
      .map((c) => ({ c, d: Math.hypot(c.x - source.x, c.y - source.y) }))
      .filter((item) => item.d < 170)
      .sort((a, b) => a.d - b.d)
      .slice(0, this.stats.chainTargets);

    for (const { c } of candidates) {
      const midX = (source.x + c.x) * 0.5 + (Math.random() - 0.5) * 26;
      const midY = (source.y + c.y) * 0.5 + (Math.random() - 0.5) * 26;
      this.bolts.push({
        points: [
          { x: source.x, y: source.y },
          { x: midX, y: midY },
          { x: c.x, y: c.y },
        ],
        color: '#8ff3ff',
        life: 0.14,
        maxLife: 0.14,
      });
      this.damageCrystal(c, arcDamage, false, true);
    }
  }

  private shatterCrystal(c: Crystal): void {
    const idx = this.crystals.indexOf(c);
    if (idx !== -1) this.crystals.splice(idx, 1);

    this.crystalsShattered++;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = 3.5;

    const isBoss = c.kind === 'boss';
    if (isBoss) this.bossesKilled++;
    this.sound.playShatter(this.combo, isBoss);
    this.shake = Math.min(16, this.shake + (isBoss ? 12 : c.kind === 'gold' ? 5.5 : 2.5));

    // Shatter burst particles
    const burstCount = isBoss ? 34 : c.kind === 'gold' ? 18 : 11;
    for (let i = 0; i < burstCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * (isBoss ? 280 : 190);
      this.particles.push({
        x: c.x,
        y: c.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: isBoss ? 4.8 : 2.4 + Math.random() * 2.2,
        color: i % 3 === 0 ? '#ffffff' : c.color,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65,
      });
    }

    // Spawn collectible shard orbs
    const orbCount = isBoss ? 10 : c.kind === 'gold' ? 5 : c.kind === 'magenta' ? 3 : 2;
    const perOrb = Math.max(1, Math.round(c.value / orbCount));
    for (let i = 0; i < orbCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 85 + Math.random() * 130;
      this.shards.push({
        x: c.x,
        y: c.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        value: perOrb,
        color: c.color,
        age: 0,
        isDarkMatter: false,
      });
    }

    if (isBoss) {
      const dm = Math.max(1, this.stats.bossLevel);
      this.shards.push({
        x: c.x,
        y: c.y,
        vx: 0,
        vy: -90,
        value: dm,
        color: '#b47cff',
        age: 0,
        isDarkMatter: true,
      });
    }

    this.floats.push({
      x: c.x,
      y: c.y - 6,
      vy: -42,
      text: `+${formatNum(Math.round(c.value * this.getComboMult()))}`,
      color: c.kind === 'gold' ? '#ffd15c' : isBoss ? '#e0b8ff' : '#ffffff',
      scale: isBoss ? 1.45 : c.kind === 'gold' ? 1.18 : 0.95,
      life: 0.65,
      maxLife: 0.65,
    });

    // Nova Shatter AoE splash
    if (this.stats.novaLevel > 0) {
      this.sound.playNova();
      this.shockwaves.push({
        x: c.x,
        y: c.y,
        radius: c.radius,
        maxRadius: this.stats.novaRadius,
        color: c.color,
        life: 0.28,
        maxLife: 0.28,
      });
      const victims = this.crystals.filter(
        (other) => other.hp > 0 && Math.hypot(other.x - c.x, other.y - c.y) <= this.stats.novaRadius + other.radius
      );
      for (const v of victims) {
        this.damageCrystal(v, this.stats.novaDamage, false, true);
      }
    }
  }

  private finishRun(): void {
    this.running = false;
    // Vacuum any remaining uncollected orbs so players never feel cheated at 0.0s
    for (const s of this.shards) {
      if (s.isDarkMatter) {
        this.runDarkMatter += s.value;
      } else {
        this.runShards += Math.max(1, Math.round(s.value * this.getComboMult()));
      }
    }
    this.shards = [];
    this.beams = [];
    this.sound.playRunEnd();
    this.emitHud();
    this.onRunEnd({
      shardsEarned: this.runShards,
      darkMatterEarned: this.runDarkMatter,
      crystalsShattered: this.crystalsShattered,
      maxCombo: this.maxCombo,
      bossesKilled: this.bossesKilled,
    });
  }

  private emitHud(): void {
    this.onHudUpdate({
      timeLeft: Math.max(0, this.timeLeft),
      duration: this.runDuration,
      runShards: this.runShards,
      runDarkMatter: this.runDarkMatter,
      combo: this.combo,
      comboMult: this.getComboMult(),
    });
  }

  private drawPolygon(x: number, y: number, r: number, sides: number, angle: number): void {
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = angle + (i * Math.PI * 2) / sides;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();

    // Screen shake offset
    if (this.shake > 0.2) {
      const sx = (Math.random() - 0.5) * this.shake;
      const sy = (Math.random() - 0.5) * this.shake;
      ctx.translate(sx, sy);
    }

    // Deep obsidian cosmic background
    const bgGrad = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.45,
      40,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.8
    );
    bgGrad.addColorStop(0, '#0f1833');
    bgGrad.addColorStop(1, '#060812');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-20, -20, this.width + 40, this.height + 40);

    // Subtle geometric cyber grid
    ctx.strokeStyle = 'rgba(92, 232, 255, 0.045)';
    ctx.lineWidth = 1;
    const gridStep = 56;
    ctx.beginPath();
    for (let x = 0; x < this.width; x += gridStep) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = 0; y < this.height; y += gridStep) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();

    // Starfield
    for (const s of this.stars) {
      ctx.fillStyle = `rgba(210, 235, 255, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shockwaves
    for (const sw of this.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.save();
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = alpha * 0.75;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, Math.max(1, sw.radius), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Crystals
    for (const c of this.crystals) {
      ctx.save();
      ctx.shadowColor = c.glow;
      ctx.shadowBlur = c.kind === 'boss' ? 26 : 14;

      // Outer crystal body
      this.drawPolygon(c.x, c.y, c.radius, c.sides, c.angle);
      ctx.fillStyle = c.hitFlash > 0.2 ? '#ffffff' : `${c.color}30`;
      ctx.fill();
      ctx.lineWidth = c.kind === 'boss' ? 3.5 : 2.2;
      ctx.strokeStyle = c.hitFlash > 0.2 ? '#ffffff' : c.color;
      ctx.stroke();

      // Inner facet core
      this.drawPolygon(c.x, c.y, c.radius * 0.48, c.sides, -c.angle * 1.4);
      ctx.fillStyle = c.hitFlash > 0.2 ? '#ffffff' : c.color;
      ctx.globalAlpha = 0.82;
      ctx.fill();

      // HP ring when damaged
      if (c.hp < c.maxHp) {
        ctx.globalAlpha = 0.95;
        ctx.shadowBlur = 0;
        const pct = Math.max(0, c.hp / c.maxHp);
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.radius + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
        ctx.strokeStyle = c.kind === 'boss' ? '#ffd15c' : c.color;
        ctx.lineWidth = c.kind === 'boss' ? 4 : 2.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Plasma beams (additive glow look)
    for (const b of this.beams) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 16;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * 2.1;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = b.width * 0.72;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.restore();
    }

    // Chain lightning arcs
    for (const bolt of this.bolts) {
      ctx.save();
      ctx.globalAlpha = bolt.life / bolt.maxLife;
      ctx.strokeStyle = bolt.color;
      ctx.shadowColor = bolt.color;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      bolt.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Shard orbs
    for (const s of this.shards) {
      ctx.save();
      ctx.shadowColor = s.color;
      ctx.shadowBlur = s.isDarkMatter ? 18 : 10;
      ctx.fillStyle = s.isDarkMatter ? '#e0b8ff' : s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.isDarkMatter ? 7 : 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Player Orbital Cutter Ring & Orbit Drones
    if (this.running) {
      const px = this.pointer.x;
      const py = this.pointer.y;
      const r = this.stats.cutterRadius;

      ctx.save();
      // Soft energy field fill
      const ringGrad = ctx.createRadialGradient(px, py, 6, px, py, r);
      ringGrad.addColorStop(0, 'rgba(92, 232, 255, 0.2)');
      ringGrad.addColorStop(0.75, 'rgba(92, 232, 255, 0.06)');
      ringGrad.addColorStop(1, 'rgba(92, 232, 255, 0)');
      ctx.fillStyle = ringGrad;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();

      // Rotating dashed outer perimeter
      ctx.translate(px, py);
      ctx.rotate(this.runElapsed * 1.15);
      ctx.strokeStyle = 'rgba(92, 232, 255, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner bright core
      ctx.shadowColor = '#5ce8ff';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5ce8ff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Draw Orbit Drones
      if (this.stats.droneCount > 0) {
        const orbitDist = r * 0.72;
        for (let i = 0; i < this.stats.droneCount; i++) {
          const a = this.droneAngle + (i * Math.PI * 2) / this.stats.droneCount;
          const dx = px + Math.cos(a) * orbitDist;
          const dy = py + Math.sin(a) * orbitDist;
          ctx.save();
          ctx.shadowColor = '#4dffb8';
          ctx.shadowBlur = 14;
          ctx.fillStyle = '#4dffb8';
          this.drawPolygon(dx, dy, 6.5, 3, a + Math.PI / 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Floating damage / shard popups
    for (const f of this.floats) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.3);
      ctx.font = `900 ${Math.round(14 * f.scale)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = f.color;
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 6;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();
  }
}
