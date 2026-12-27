import { DIFFICULTY_META, HERO_META } from '../engine/constants.ts';
import { RARITY_LABELS_ID } from '../engine/progression.ts';
import { PATTERN_LABELS_ID } from '../ga/genome.ts';
import type { DifficultyId, HeroId, UISnapshot } from '../types.ts';

export interface OverlayActions {
  onSelectHero: (hero: HeroId) => void;
  onSelectDifficulty: (diff: DifficultyId) => void;
  onStartRun: () => void;
  onPickCard: (cardId: string) => void;
  onRerollCards: () => void;
  onGambleShrine: (bet: 'essence' | 'heart') => void;
  onLaunchNextWave: () => void;
  onPickRelic: (relicId: string) => void;
  onResume: () => void;
  onReturnTitle: () => void;
  onContinueEndless: () => void;
  onExportJSON: () => void;
  onToggleGrimoire: () => void;
}

export class OverlaysView {
  private el: HTMLElement;
  private actions: OverlayActions;
  private lastKey = '';

  constructor(el: HTMLElement, actions: OverlayActions) {
    this.el = el;
    this.actions = actions;

    this.el.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button[data-ov]') as HTMLButtonElement | null;
      if (!btn) return;
      btn.blur();
      const ov = btn.dataset.ov;
      if (ov === 'hero') this.actions.onSelectHero(btn.dataset.val as HeroId);
      else if (ov === 'diff') this.actions.onSelectDifficulty(btn.dataset.val as DifficultyId);
      else if (ov === 'start') this.actions.onStartRun();
      else if (ov === 'card') this.actions.onPickCard(btn.dataset.val ?? '');
      else if (ov === 'reroll') this.actions.onRerollCards();
      else if (ov === 'shrine') this.actions.onGambleShrine(btn.dataset.val as 'essence' | 'heart');
      else if (ov === 'next-wave') this.actions.onLaunchNextWave();
      else if (ov === 'relic') this.actions.onPickRelic(btn.dataset.val ?? '');
      else if (ov === 'resume') this.actions.onResume();
      else if (ov === 'title') this.actions.onReturnTitle();
      else if (ov === 'endless') this.actions.onContinueEndless();
      else if (ov === 'export') this.actions.onExportJSON();
      else if (ov === 'grimoire') this.actions.onToggleGrimoire();
    });
  }

  render(snap: UISnapshot): void {
    const stateKey = [
      snap.phase,
      snap.hero,
      snap.difficulty,
      snap.generation,
      snap.cardPicked,
      snap.shrineUsed,
      snap.shrineResult?.outcome ?? '',
      snap.essence,
      snap.hp,
      snap.waveCards.map((c) => c.id).join(','),
      snap.bossRelicChoices.map((r) => r.id).join(','),
      snap.bossWarningText?.title ?? '',
      snap.endSummary?.victory ?? '',
    ].join('|');

    if (stateKey === this.lastKey) return;
    this.lastKey = stateKey;

    if (snap.phase === 'playing') {
      this.el.innerHTML = '';
      this.el.className = 'overlay-layer hidden';
      return;
    }

    if (snap.phase === 'title') {
      // Cinematic split layout: floating header at top, open transparent window over 3D KayKit diorama, glass dock at bottom!
      this.el.className = 'overlay-layer title-mode';
      const partnerHero: HeroId = snap.hero === 'knight' ? 'witch' : 'knight';
      this.el.innerHTML = `
        <div class="title-top-hero">
          <div class="title-eyebrow">◈ ALKIMIA GELAP • 3D BULLET-HELL • ALGORITMA GENETIKA</div>
          <h1 class="title-h1">EVOARENA <span>KAWAH OUROBOROS</span></h1>
          <p class="title-subline">Pasukan monster berevolusi membaca kebiasaanmu dalam 6 Generasi — bersama Rekan AI Adaptif.</p>
        </div>

        <div class="title-spacer" aria-hidden="true"></div>

        <div class="title-bottom-dock">
          <div class="hero-grid compact">
            ${(['knight', 'witch'] as HeroId[])
              .map((h) => {
                const m = HERO_META[h];
                const active = snap.hero === h;
                return `<button data-ov="hero" data-val="${h}" class="hero-btn ${active ? 'selected' : ''}">
                  <div class="hb-top">
                    <span class="hb-name">${m.name}</span>
                    <span class="hb-hp">${'♥'.repeat(m.baseStats.maxHp)}</span>
                  </div>
                  <div class="hb-role">${m.role}</div>
                  <div class="hb-detail">• ${m.weaponDesc} • ${m.focusDesc}</div>
                </button>`;
              })
              .join('')}
          </div>
          <div class="partner-note">✦ ${HERO_META[partnerHero].partnerTitle} — otomatis melindungi &amp; menandai <b>Tanda Tandem (100% Crit)</b></div>

          <div class="dock-action-row">
            <div class="diff-pills">
              ${(['normal', 'expert'] as DifficultyId[])
                .map(
                  (d) => `<button data-ov="diff" data-val="${d}" class="diff-pill ${snap.difficulty === d ? 'selected' : ''}" title="${DIFFICULTY_META[d].desc}">
                    ${d === 'normal' ? 'Normal' : 'Ahli (Padat)'}
                  </button>`
                )
                .join('')}
            </div>
            <button data-ov="start" class="cta-btn">MASUK KE KAWAH</button>
          </div>

          <div class="ctrl-strip">
            <span>WASD Gerak</span><span>E Auto-Bidik</span><span>F Auto-Tembak</span>
            <span>Shift Fokus / Laser</span><span>Space Dash</span><span>C Segel</span><span>Q Rekan</span><span>Tab Kitab GA</span>
          </div>
        </div>
      `;
      return;
    }

    if (snap.phase === 'boss_warning' && snap.bossWarningText) {
      this.el.className = 'overlay-layer boss-warn-mode';
      this.el.innerHTML = `
        <div class="boss-warn-box">
          <div class="bw-eyebrow">⚠ PERINGATAN MAGNUM OPUS ⚠</div>
          <div class="bw-title">${snap.bossWarningText.title}</div>
          <div class="bw-spell">${snap.bossWarningText.spell}</div>
        </div>
      `;
      return;
    }

    if (snap.phase === 'evolution') {
      const latest = snap.summaries[snap.summaries.length - 1];
      const nextGen = snap.generation + 1;
      const nextIsBoss = nextGen % 3 === 0;
      const elitesHtml = latest
        ? latest.topElites
            .slice(0, 2)
            .map(
              (el) => `<span class="elite-badge">★ ${el.archetypeName} (${PATTERN_LABELS_ID[el.genes.patternType]} • Fit ${Math.round(el.fitness)})</span>`
            )
            .join('')
        : '';

      const shrineSection = snap.shrineUsed && snap.shrineResult
        ? `<div class="shrine-result ${snap.shrineResult.outcome}">
            <b>${snap.shrineResult.title}</b> — ${snap.shrineResult.description}
          </div>`
        : `<div class="shrine-box">
            <div class="shrine-head">
              <b>ALTAR TARUHAN KAWAH</b>
              <span>45% Jackpot • 35% Campuran • 20% Murka (Bonus Peti Emas!)</span>
            </div>
            <div class="shrine-btns">
              <button data-ov="shrine" data-val="essence" class="shrine-btn" ${snap.essence < snap.shrineEssenceCost ? 'disabled' : ''}>
                Taruh ${snap.shrineEssenceCost} Esensi
              </button>
              <button data-ov="shrine" data-val="heart" class="shrine-btn heart" ${snap.hp <= 1 ? 'disabled' : ''}>
                Korbangkan 1 Hati (Mitos!)
              </button>
            </div>
          </div>`;

      this.el.className = 'overlay-layer modal-mode';
      this.el.innerHTML = `
        <div class="modal-card wide">
          <div class="modal-eyebrow">TRANSMUTASI SELESAI • GENERASI ${snap.generation} → ${nextGen}${nextIsBoss ? ' (BOSS!)' : ''}</div>
          <div class="modal-head-row">
            <h2 class="modal-title">${nextIsBoss ? 'MAGNUM OPUS BANGKIT!' : 'PILIH KARTU TRANSMUTASI'}</h2>
            <button data-ov="grimoire" class="ghost-btn small">◈ Buka Kitab GA</button>
          </div>

          ${latest ? `<div class="evo-summary-row">
            <div class="elites-wrap">${elitesHtml}</div>
            <div class="evo-insight">${latest.counterInsights.slice(0, 2).join(' • ')}</div>
            <div class="evo-comp-note">✦ ${latest.companionAdaptationNote}</div>
          </div>` : ''}

          <div class="cards-grid">
            ${snap.waveCards
              .map(
                (c) => `<button data-ov="card" data-val="${c.id}" class="trans-card rarity-${c.rarity} ${snap.cardPicked ? 'locked' : ''}" ${snap.cardPicked ? 'disabled' : ''}>
                  <span class="card-rarity">${RARITY_LABELS_ID[c.rarity]}</span>
                  <div class="card-title">${c.title}</div>
                  <div class="card-pros">+ ${c.prosText}</div>
                  ${c.consText ? `<div class="card-cons">− ${c.consText}</div>` : ''}
                  <div class="card-lore">${c.lore}</div>
                </button>`
              )
              .join('')}
          </div>

          <div class="evo-toolbar">
            <button data-ov="reroll" class="ghost-btn" ${snap.cardPicked || snap.essence < snap.rerollCost ? 'disabled' : ''}>
              Kocok Ulang (${snap.rerollCost} Esensi)
            </button>
            <div class="essence-live">Esensi: <b class="gold">${snap.essence}</b> • HP: <b>${snap.hp}/${snap.maxHp}</b></div>
            <button data-ov="next-wave" class="cta-btn small">
              ${nextIsBoss ? 'HADAPI BOSS →' : `MULAI GEN ${nextGen} →`}
            </button>
          </div>

          ${shrineSection}
        </div>
      `;
      return;
    }

    if (snap.phase === 'relic_draft') {
      this.el.className = 'overlay-layer modal-mode';
      this.el.innerHTML = `
        <div class="modal-card wide">
          <div class="modal-eyebrow">MAGNUM OPUS TUMBANG • +1 HATI &amp; PILAR DIPULIHKAN</div>
          <h2 class="modal-title">PILIH 1 RELIK ALKIMIA</h2>
          <div class="cards-grid">
            ${snap.bossRelicChoices
              .map(
                (r) => `<button data-ov="relic" data-val="${r.id}" class="trans-card rarity-mythic" style="border-color:${r.accentColor}">
                  <span class="card-rarity" style="color:${r.accentColor}">RELIK</span>
                  <div class="card-title">${r.title}</div>
                  <div class="card-pros">${r.effectText}</div>
                  <div class="card-lore">${r.lore}</div>
                </button>`
              )
              .join('')}
          </div>
        </div>
      `;
      return;
    }

    if (snap.phase === 'paused') {
      this.el.className = 'overlay-layer modal-mode';
      this.el.innerHTML = `
        <div class="modal-card narrow">
          <div class="modal-eyebrow">SANCTUM DIJEDA</div>
          <h2 class="modal-title">JEDA PERTARUNGAN</h2>
          <p class="pause-tip">Buka <b>Kitab Evolusi</b> untuk melihat kurva fitness, silsilah DNA musuh, atau ubah volatilitas mutasi langsung.</p>
          <div class="stack-btns">
            <button data-ov="resume" class="cta-btn">LANJUTKAN</button>
            <button data-ov="grimoire" class="ghost-btn">◈ Buka / Tutup Kitab GA</button>
            <button data-ov="title" class="ghost-btn">Kembali ke Menu Utama</button>
          </div>
        </div>
      `;
      return;
    }

    if ((snap.phase === 'victory' || snap.phase === 'gameover') && snap.endSummary) {
      const es = snap.endSummary;
      this.el.className = 'overlay-layer modal-mode';
      const histRows = es.history
        .slice(0, 5)
        .map(
          (r) => `<tr>
            <td>${r.victory ? '✓' : '✗'} Gen ${r.maxGeneration}</td>
            <td>${HERO_META[r.hero].name}</td>
            <td>${r.score.toLocaleString('id-ID')}</td>
            <td>×${r.maxCombo.toFixed(1)}</td>
          </tr>`
        )
        .join('');

      this.el.innerHTML = `
        <div class="modal-card wide">
          <div class="modal-eyebrow">${es.victory ? '◈ KAWAH DISEGEL' : '✗ AUTOPSI SANCTUM'}</div>
          <h2 class="modal-title">${es.victory ? 'KEMENANGAN PENJAGA!' : 'GUGUR DI KAWAH OUROBOROS'}</h2>
          <p class="end-sub">
            ${es.victory
              ? `Kau menundukkan seluruh 6 Generasi dalam ${es.runTimeSec} detik${es.isNewRecord ? ' • <b>REKOR BARU!</b>' : ''}`
              : `Ditumbangkan oleh <b>${es.killerSpecies}</b> pada Generasi ${snap.generation} (${es.runTimeSec} dtk).`}
          </p>

          <div class="autopsy-grid">
            <div><span>SKOR AKHIR</span><b>${snap.score.toLocaleString('id-ID')}</b></div>
            <div><span>TOTAL DAMAGE</span><b>${es.damageDealtTotal.toLocaleString('id-ID')}</b></div>
            <div><span>COMBO PUNCAK</span><b>×${es.maxCombo.toFixed(1)}</b></div>
            <div><span>TOTAL GRAZE</span><b>${snap.grazeCount}</b></div>
            <div><span>MONSTER GUGUR</span><b>${snap.kills}</b></div>
            <div><span>GEN TERGANAS</span><b>Gen ${es.bestFitGen}</b></div>
          </div>

          <div class="history-wrap">
            <div class="sec-head">KRONIK SANCTUM (REKOR LOKAL)</div>
            <table class="hist-table">
              <thead><tr><th>Hasil</th><th>Hero</th><th>Skor</th><th>Combo</th></tr></thead>
              <tbody>${histRows}</tbody>
            </table>
          </div>

          <div class="title-actions">
            ${es.victory ? `<button data-ov="endless" class="cta-btn">LANJUT JURANG TANPA AKHIR (GEN ${snap.generation + 1}+)</button>` : ''}
            <button data-ov="start" class="cta-btn ${es.victory ? 'alt' : ''}">MAIN LAGI</button>
            <button data-ov="export" class="ghost-btn">Ekspor Laporan JSON</button>
            <button data-ov="title" class="ghost-btn">Menu Utama</button>
          </div>
        </div>
      `;
    }
  }
}
