import { PATTERN_LABELS_ID } from '../ga/genome.ts';
import { SPECIES_META } from '../engine/constants.ts';
import type { GenerationSummary, UISnapshot } from '../types.ts';

export class TelemetryPanel {
  private el: HTMLElement;
  private actions: {
    onInspect: (id: string) => void;
    onUpdateGA: (partial: { baseMutationRate?: number; populationScale?: number }) => void;
    onExportJSON: () => void;
    onExportCSV: () => void;
    onClose?: () => void;
  };
  private chartCanvas: HTMLCanvasElement | null = null;
  private lastSummariesLen = -1;
  private lastDriftKey = '';
  private lastInsightsKey = '';
  private lastInspectorKey = '';
  private wired = false;

  constructor(el: HTMLElement, actions: TelemetryPanel['actions']) {
    this.el = el;
    this.actions = actions;
  }

  private ensureShell(): void {
    if (this.wired) return;
    this.wired = true;
    this.el.innerHTML = `
      <div class="grim-header">
        <div>
          <div class="grim-title">◈ KITAB EVOLUSI LANGSUNG</div>
          <div class="grim-sub">Telemetri Algoritma Genetika • Tab / Esc untuk tutup</div>
        </div>
        <button id="btn-close-grim" class="grim-close-btn" title="Tutup Kitab (Tab / Esc)">×</button>
      </div>

      <section class="grim-sec">
        <div class="sec-head">KURVA RESONANSI (FITNESS)</div>
        <canvas id="ga-fitness-chart" width="320" height="120"></canvas>
      </section>

      <section class="grim-sec" id="grim-drift"></section>
      <section class="grim-sec" id="grim-insights"></section>
      <section class="grim-sec" id="grim-inspector"></section>

      <section class="grim-sec" id="grim-exp">
        <div class="sec-head">EKSPERIMEN GA (LIVE)</div>
        <label class="slider-row">
          <span>Volatilitas Mutasi: <b id="ga-mut-val">18%</b></span>
          <input id="ga-mut-slider" type="range" min="8" max="45" value="18" />
        </label>
        <label class="slider-row">
          <span>Skala Populasi: <b id="ga-pop-val">100%</b></span>
          <input id="ga-pop-slider" type="range" min="70" max="140" step="10" value="100" />
        </label>
        <div class="exp-btns">
          <button id="btn-export-json" class="grim-btn">Ekspor JSON</button>
          <button id="btn-export-csv" class="grim-btn">Ekspor CSV</button>
        </div>
      </section>
    `;

    this.chartCanvas = this.el.querySelector('#ga-fitness-chart');
    const mutSlider = this.el.querySelector('#ga-mut-slider') as HTMLInputElement;
    const popSlider = this.el.querySelector('#ga-pop-slider') as HTMLInputElement;

    mutSlider.addEventListener('input', () => {
      const v = Number(mutSlider.value);
      const label = this.el.querySelector('#ga-mut-val');
      if (label) label.textContent = `${v}%`;
      this.actions.onUpdateGA({ baseMutationRate: v / 100 });
    });

    popSlider.addEventListener('input', () => {
      const v = Number(popSlider.value);
      const label = this.el.querySelector('#ga-pop-val');
      if (label) label.textContent = `${v}%`;
      this.actions.onUpdateGA({ populationScale: v / 100 });
    });

    this.el.querySelector('#btn-export-json')?.addEventListener('click', () => this.actions.onExportJSON());
    this.el.querySelector('#btn-export-csv')?.addEventListener('click', () => this.actions.onExportCSV());
    this.el.querySelector('#btn-close-grim')?.addEventListener('click', () => this.actions.onClose?.());

    this.el.addEventListener('click', (e) => {
      const item = (e.target as HTMLElement).closest('button[data-inspect]') as HTMLButtonElement | null;
      if (item && item.dataset.inspect) {
        item.blur();
        this.actions.onInspect(item.dataset.inspect);
      }
    });
  }

  private drawChart(summaries: GenerationSummary[]): void {
    const canvas = this.chartCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#0d0919';
    ctx.fillRect(0, 0, w, h);

    // Grid lines
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const y = (h * i) / 4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (summaries.length === 0) {
      ctx.fillStyle = '#8b7ea3';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Menunggu akhir Generasi 1...', w / 2, h / 2);
      return;
    }

    const padX = 22;
    const padY = 18;
    const maxVal = Math.max(20, ...summaries.map((s) => s.maxFitness));

    const plotSeries = (key: 'maxFitness' | 'avgFitness' | 'minFitness', color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      summaries.forEach((s, i) => {
        const x =
          summaries.length === 1
            ? w / 2
            : padX + (i / (summaries.length - 1)) * (w - padX * 2);
        const y = h - padY - (s[key] / maxVal) * (h - padY * 2);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      summaries.forEach((s, i) => {
        const x =
          summaries.length === 1
            ? w / 2
            : padX + (i / (summaries.length - 1)) * (w - padX * 2);
        const y = h - padY - (s[key] / maxVal) * (h - padY * 2);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 2.8, 0, Math.PI * 2);
        ctx.fill();
      });
    };

    plotSeries('maxFitness', '#ffd166');
    plotSeries('avgFitness', '#5ce1e6');
    plotSeries('minFitness', '#ff4d8d');

    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd166';
    ctx.fillText('MAX', 8, 12);
    ctx.fillStyle = '#5ce1e6';
    ctx.fillText('AVG', 38, 12);
    ctx.fillStyle = '#ff4d8d';
    ctx.fillText('MIN', 68, 12);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#b9acd1';
    ctx.fillText(`Peak ${Math.round(maxVal)}`, w - 8, 12);
  }

  render(snap: UISnapshot): void {
    this.ensureShell();

    if (this.lastSummariesLen !== snap.summaries.length) {
      this.lastSummariesLen = snap.summaries.length;
      this.drawChart(snap.summaries);
    }

    // Trait drift bars from live population or latest summary
    const driftEl = this.el.querySelector('#grim-drift');
    if (driftEl) {
      const avg = (fn: (g: UISnapshot['currentRoster'][number]['genome']['genes']) => number): number => {
        if (snap.currentRoster.length > 0) {
          return Math.round(
            (snap.currentRoster.reduce((a, r) => a + fn(r.genome.genes), 0) / snap.currentRoster.length) *
              100
          );
        }
        const last = snap.summaries[snap.summaries.length - 1];
        if (!last) return 0;
        const dummy = {
          patternType: 'aimed' as const,
          ...last.avgGenes,
        };
        return Math.round(fn(dummy) * 100);
      };

      const rows = [
        { lbl: 'Akurasi Prediktif', val: avg((g) => g.leadPrediction), cls: 'cyan' },
        { lbl: 'Kecepatan Peluru', val: avg((g) => g.bulletSpeed), cls: 'magenta' },
        { lbl: 'Laju Tembakan', val: avg((g) => g.fireRate), cls: 'gold' },
        { lbl: 'Refleks Hindar', val: avg((g) => g.dodgeReflex), cls: 'violet' },
        { lbl: 'Vitalitas / HP', val: avg((g) => g.vitality), cls: 'emerald' },
      ];
      const intactCount = snap.pillarStates.filter((p) => p.status !== 'broken').length;
      const driftKey = `${rows.map((r) => r.val).join(',')}|${snap.liveStats.damage}|${snap.liveStats.critChance}|${snap.liveStats.critMultiplier}|${snap.liveStats.extraVolatility}|${intactCount}`;
      if (driftKey !== this.lastDriftKey) {
        this.lastDriftKey = driftKey;
        driftEl.innerHTML = `
          <div class="sec-head">PERGESERAN SIFAT (POPULASI)</div>
          ${rows
            .map(
              (r) => `
            <div class="trait-row">
              <div class="trait-meta"><span>${r.lbl}</span><span>${r.val}%</span></div>
              <div class="trait-bar"><div class="trait-fill ${r.cls}" style="width:${Math.min(100, r.val)}%"></div></div>
            </div>`
            )
            .join('')}
          <div class="stat-mini-grid">
            <div>DMG: <b>${snap.liveStats.damage}</b></div>
            <div>CRIT: <b>${snap.liveStats.critChance}%</b> (×${snap.liveStats.critMultiplier})</div>
            <div>Volatilitas+: <b>${snap.liveStats.extraVolatility}%</b></div>
            <div>Pilar Utuh: <b>${intactCount}/4</b></div>
          </div>
        `;
      }
    }

    // Adaptive counter-insight feed
    const insEl = this.el.querySelector('#grim-insights');
    if (insEl) {
      const latest = snap.summaries[snap.summaries.length - 1];
      const insKey = latest ? `G${latest.generation}:${latest.maxFitness}` : 'none';
      if (insKey !== this.lastInsightsKey) {
        this.lastInsightsKey = insKey;
        if (!latest) {
          insEl.innerHTML = `
            <div class="sec-head">ANALISIS ADAPTASI KAWAH</div>
            <div class="insight-box">
              Kawah sedang merekam kebiasaan gerakmu (arah putar, jarak tempur, &amp; perlindungan pilar). Selesaikan Gen 1 untuk melihat evolusi pertama!
            </div>
          `;
        } else {
          insEl.innerHTML = `
            <div class="sec-head">ANALISIS ADAPTASI (GEN ${latest.generation} → ${latest.generation + 1})</div>
            <ul class="insight-list">
              ${latest.counterInsights.map((t) => `<li>${t}</li>`).join('')}
            </ul>
            <div class="comp-note">✦ ${latest.companionAdaptationNote}</div>
          `;
        }
      }
    }

    // DNA Inspector (diff chips separately from card HP so chip buttons never unmount mid-click)
    const inspEl = this.el.querySelector('#grim-inspector');
    if (inspEl) {
      const sel = snap.selectedInspect;
      const rosterIds = snap.currentRoster.slice(0, 8).map((r) => r.genome.id).join(',');
      const chipsKey = `${rosterIds}|${sel?.genome.id ?? ''}`;

      if (!sel) {
        if (this.lastInspectorKey !== 'empty') {
          this.lastInspectorKey = 'empty';
          inspEl.innerHTML = `<div class="sec-head">INSPEKTOR DNA & SILSILAH</div><div class="insight-box">Tidak ada spesimen aktif.</div>`;
        }
        return;
      }

      if (chipsKey !== this.lastInspectorKey) {
        this.lastInspectorKey = chipsKey;
        const pills = snap.currentRoster
          .slice(0, 8)
          .map(
            (r) =>
              `<button data-inspect="${r.genome.id}" class="dna-chip ${sel.genome.id === r.genome.id ? 'active' : ''} ${r.isBoss ? 'boss' : r.genome.isElite ? 'elite' : ''}">
                ${r.isBoss ? 'BOSS' : r.genome.isElite ? '★' : ''}${r.genome.id.split('-')[1] ?? r.genome.id}
              </button>`
          )
          .join('');
        const g = sel.genome;
        const hex = `#${g.emissiveColor.toString(16).padStart(6, '0')}`;
        inspEl.innerHTML = `
          <div class="sec-head">INSPEKTOR DNA & SILSILAH</div>
          <div class="dna-chips">${pills}</div>
          <div class="dna-card">
            <div class="dna-top">
              <span class="dna-dot" style="background:${hex}"></span>
              <span class="dna-name">${g.archetypeName}</span>
            </div>
            <div class="dna-sub">
              ${SPECIES_META[g.species].role} • Pola: <b>${PATTERN_LABELS_ID[g.genes.patternType]}</b>
            </div>
            <div class="dna-lineage">
              Silsilah: <b>${g.parentIds ? `${g.parentIds[0]} × ${g.parentIds[1]}` : g.isImmigrant ? 'Mutan Liar Baru' : 'Benih Awal Gen 1'}</b>
            </div>
            <div class="dna-budget" id="dna-hp-live">
              Prima Materia: <b>${g.energyCost.toFixed(2)} / ${g.budgetCap.toFixed(2)}</b> • HP: ${sel.hp}/${sel.maxHp}
            </div>
          </div>
        `;
      } else {
        const hpLine = inspEl.querySelector('#dna-hp-live');
        if (hpLine) {
          const g = sel.genome;
          const nextText = `Prima Materia: <b>${g.energyCost.toFixed(2)} / ${g.budgetCap.toFixed(2)}</b> • HP: ${sel.hp}/${sel.maxHp}`;
          if (hpLine.innerHTML !== nextText) hpLine.innerHTML = nextText;
        }
      }
    }
  }
}
