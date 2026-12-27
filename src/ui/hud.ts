import { HERO_META } from '../engine/constants.ts';
import type { UISnapshot } from '../types.ts';

export class HudView {
  private topbarEl: HTMLElement;
  private stageHudEl: HTMLElement;
  private actions: {
    onToggleAutoFire: () => void;
    onToggleMute: () => void;
    onToggleBgm: () => void;
    onTogglePause: () => void;
    onToggleGrimoire: () => void;
    onCycleStance: () => void;
  };
  private grimoireOpen = true;
  private lastTopbarKey = '';
  private lastStageKey = '';

  constructor(
    topbarEl: HTMLElement,
    stageHudEl: HTMLElement,
    actions: HudView['actions']
  ) {
    this.topbarEl = topbarEl;
    this.stageHudEl = stageHudEl;
    this.actions = actions;

    this.topbarEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button[data-act]') as HTMLButtonElement | null;
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'autofire') this.actions.onToggleAutoFire();
      else if (act === 'mute') this.actions.onToggleMute();
      else if (act === 'bgm') this.actions.onToggleBgm();
      else if (act === 'pause') this.actions.onTogglePause();
      else if (act === 'grimoire') {
        this.grimoireOpen = !this.grimoireOpen;
        this.actions.onToggleGrimoire();
      }
    });

    this.stageHudEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button[data-act="stance"]');
      if (btn) this.actions.onCycleStance();
    });
  }

  private ensureTopbarShell(): void {
    if (this.topbarEl.dataset.wired) return;
    this.topbarEl.dataset.wired = '1';
    this.topbarEl.innerHTML = `
      <div class="tb-brand">
        <span class="tb-logo-mark">◈</span>
        <div>
          <div class="tb-title">EVOARENA</div>
          <div class="tb-sub">Kawah Ouroboros</div>
        </div>
      </div>
      <div id="tb-stats" class="tb-stats"></div>
      <div class="tb-controls">
        <button data-act="autofire" id="btn-autofire" class="icon-btn active" title="Tembak Otomatis (F)">AUTO: ON</button>
        <button data-act="bgm" id="btn-bgm" class="icon-btn active" title="Musik Latar">♫</button>
        <button data-act="mute" id="btn-mute" class="icon-btn active" title="Suara">🔊</button>
        <button data-act="pause" id="btn-pause" class="icon-btn" title="Jeda (P / Esc)">❚❚</button>
        <button data-act="grimoire" id="btn-grimoire" class="icon-btn active" title="Kitab Evolusi">Kitab</button>
      </div>
    `;
  }

  render(snap: UISnapshot): void {
    this.ensureTopbarShell();

    // Update persistent control button states without destroying DOM nodes
    const autoBtn = this.topbarEl.querySelector('#btn-autofire') as HTMLButtonElement | null;
    if (autoBtn) {
      autoBtn.classList.toggle('active', snap.autoFire);
      const t = snap.autoFire ? 'AUTO: ON' : 'AUTO: OFF';
      if (autoBtn.textContent !== t) autoBtn.textContent = t;
    }
    const bgmBtn = this.topbarEl.querySelector('#btn-bgm') as HTMLButtonElement | null;
    if (bgmBtn) bgmBtn.classList.toggle('active', snap.bgmEnabled);
    const muteBtn = this.topbarEl.querySelector('#btn-mute') as HTMLButtonElement | null;
    if (muteBtn) {
      muteBtn.classList.toggle('active', !snap.muted);
      const t = snap.muted ? '🔇' : '🔊';
      if (muteBtn.textContent !== t) muteBtn.textContent = t;
    }
    const pauseBtn = this.topbarEl.querySelector('#btn-pause') as HTMLButtonElement | null;
    if (pauseBtn) {
      pauseBtn.classList.toggle('active', snap.phase === 'paused');
      const t = snap.phase === 'paused' ? '▶' : '❚❚';
      if (pauseBtn.textContent !== t) pauseBtn.textContent = t;
    }
    const grimBtn = this.topbarEl.querySelector('#btn-grimoire') as HTMLButtonElement | null;
    if (grimBtn) grimBtn.classList.toggle('active', this.grimoireOpen);

    // Diff stats strip HTML
    const topbarKey = `${snap.hp}/${snap.maxHp}|${snap.grazeCount}|${snap.comboMult.toFixed(1)}|${Math.round(snap.bombCharge * 100)}|${snap.bombs}/${snap.maxBombs}|${snap.essence}|${snap.generation}|${snap.isBossWave}|${snap.endlessMode}|${snap.score}|${snap.bestScore}`;
    if (topbarKey !== this.lastTopbarKey) {
      this.lastTopbarKey = topbarKey;
      const statsEl = this.topbarEl.querySelector('#tb-stats');
      if (statsEl) {
        const hearts = Array.from({ length: snap.maxHp }, (_, i) =>
          i < snap.hp ? '<span class="heart full">♥</span>' : '<span class="heart empty">♡</span>'
        ).join('');
        const bombPips = Array.from({ length: snap.maxBombs }, (_, i) =>
          `<span class="bomb-pip ${i < snap.bombs ? 'ready' : ''}"></span>`
        ).join('');
        const waveBadge = snap.isBossWave
          ? `<span class="wave-badge boss">GEN ${snap.generation} • BOSS</span>`
          : snap.endlessMode
            ? `<span class="wave-badge endless">JURANG GEN ${snap.generation}</span>`
            : `<span class="wave-badge">GEN ${snap.generation}/${snap.maxCampaignGen}</span>`;
        const comboClass = snap.comboMult >= 5 ? 'overdrive' : snap.comboMult >= 3 ? 'hot' : '';

        statsEl.innerHTML = `
          <div class="tb-pill">
            <span class="lbl">HP</span>
            <span class="hearts">${hearts}</span>
          </div>
          <div class="tb-pill">
            <span class="lbl">GRAZE ${snap.grazeCount}</span>
            <span class="combo-tag ${comboClass}">×${snap.comboMult.toFixed(1)} ${snap.comboLabel}</span>
            <div class="mini-bar"><div class="mini-fill cyan" style="width:${Math.round(snap.bombCharge * 100)}%"></div></div>
          </div>
          <div class="tb-pill">
            <span class="lbl">SEGEL (C)</span>
            <div class="bomb-pips">${bombPips}</div>
          </div>
          <div class="tb-pill essence">
            <span class="lbl">ESENSI</span>
            <span class="val gold">${snap.essence}</span>
          </div>
          ${waveBadge}
          <div class="tb-score">
            <div class="score-val">${snap.score.toLocaleString('id-ID')}</div>
            <div class="score-best">Rekor: ${snap.bestScore.toLocaleString('id-ID')}</div>
          </div>
        `;
      }
    }

    // Stage HUD (Boss Banner, Companion Badge, Toast, Onboarding Hints, Relics strip)
    if (snap.phase === 'title') {
      if (this.lastStageKey !== 'title') {
        this.lastStageKey = 'title';
        this.stageHudEl.innerHTML = '';
      }
      return;
    }

    const dashPct = Math.round((1 - snap.dashCooldownRatio) * 100);
    const companionPct = Math.round(snap.companionStamina * 100);
    const compName = HERO_META[snap.companionHero].name;
    const showHints =
      snap.generation === 1 &&
      snap.phase === 'playing' &&
      (!snap.onboarding.focused || !snap.onboarding.dashed);

    const stageKey = [
      snap.phase,
      snap.boss?.hp ?? 0,
      snap.boss?.phase ?? 0,
      snap.toastMessage ?? '',
      snap.ownedRelics.length,
      dashPct,
      companionPct,
      snap.companionEffectiveStance,
      snap.companionRecovering ? snap.companionRecoverySec.toFixed(1) : '0',
      snap.tandemTargetName ?? '',
      snap.enemiesRemaining,
      showHints,
      snap.onboarding.moved,
      snap.onboarding.focused,
      snap.onboarding.dashed,
      snap.bonusAlphaActive,
    ].join('|');

    if (stageKey === this.lastStageKey) return;
    this.lastStageKey = stageKey;

    const bossHtml = snap.boss
      ? `<div class="boss-banner phase-${snap.boss.phase}">
          <div class="boss-title">${snap.boss.title}</div>
          <div class="boss-spell">${snap.boss.spellCard}</div>
          <div class="boss-hp-wrap">
            <div class="boss-hp-fill" style="width:${Math.max(0, (snap.boss.hp / snap.boss.maxHp) * 100)}%"></div>
          </div>
          <div class="boss-hp-num">${snap.boss.hp} / ${snap.boss.maxHp} • Fase ${snap.boss.phase}/2</div>
        </div>`
      : '';

    const toastHtml = snap.toastMessage
      ? `<div class="toast-msg">${snap.toastMessage}</div>`
      : '';

    const relicsHtml =
      snap.ownedRelics.length > 0
        ? `<div class="relic-strip">${snap.ownedRelics
            .map(
              (r) =>
                `<span class="relic-chip" style="border-color:${r.accentColor};color:${r.accentColor}">${r.title}</span>`
            )
            .join('')}</div>`
        : '';

    const hintsHtml = showHints
      ? `<div class="hint-bar">
          <span class="${snap.onboarding.moved ? 'done' : ''}">WASD Gerak</span>
          <span class="${snap.onboarding.focused ? 'done' : ''}">Shift Fokus</span>
          <span class="${snap.onboarding.dashed ? 'done' : ''}">Space Dash</span>
          <span>C Ledakan Segel</span>
          <span>Q Sikap Rekan</span>
        </div>`
      : '';

    const bonusHtml = snap.bonusAlphaActive
      ? `<div class="bonus-alpha-pill">★ ALPHA BONUS AKTIF — Drop Peti Emas!</div>`
      : '';

    this.stageHudEl.innerHTML = `
      ${bossHtml}
      ${bonusHtml}
      ${toastHtml}
      ${relicsHtml}
      <div class="bottom-left-hud">
        <div class="companion-card ${snap.companionRecovering ? 'recovering' : ''}">
          <div class="comp-head">
            <span class="comp-name">✦ ${compName}</span>
            <button data-act="stance" class="stance-btn" title="Tekan Q untuk ganti sikap">Q: ${snap.companionEffectiveStance}</button>
          </div>
          <div class="comp-bar">
            <div class="comp-fill" style="width:${snap.companionRecovering ? 100 : companionPct}%"></div>
          </div>
          <div class="comp-foot">
            ${
              snap.companionRecovering
                ? `Pemulihan Aether (${snap.companionRecoverySec.toFixed(1)} dtk • dekati untuk 2× cepat)`
                : snap.tandemTargetName
                  ? `Tanda Tandem → <b class="gold">${snap.tandemTargetName}</b> (100% Crit!)`
                  : `Daya Tahan ${companionPct}% • Monster tersisa: ${snap.enemiesRemaining}`
            }
          </div>
        </div>
        <div class="dash-pill">
          <span>DASH (Space)</span>
          <div class="mini-bar"><div class="mini-fill gold" style="width:${dashPct}%"></div></div>
        </div>
      </div>
      ${hintsHtml}
    `;
  }
}
