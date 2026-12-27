import './style.css';
import { EvoArenaGame } from './engine/game.ts';
import { DamageNumbersOverlay } from './ui/damageNumbers.ts';
import { HudView } from './ui/hud.ts';
import { OverlaysView } from './ui/overlays.ts';
import { TelemetryPanel } from './ui/telemetryPanel.ts';

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function bootstrap(): Promise<void> {
  const stageEl = document.getElementById('arena-stage')!;
  const topbarEl = document.getElementById('topbar')!;
  const stageHudEl = document.getElementById('stage-hud')!;
  const overlayEl = document.getElementById('overlay-layer')!;
  const grimoireEl = document.getElementById('grimoire-panel')!;
  const loadScreen = document.getElementById('loading-screen')!;
  const loadText = document.getElementById('loading-text')!;
  const loadFill = document.getElementById('loading-fill')!;

  const damageOverlay = new DamageNumbersOverlay(stageEl);

  let game!: EvoArenaGame;

  const hud = new HudView(topbarEl, stageHudEl, {
    onToggleAutoFire: () => game.toggleAutoFire(),
    onToggleMute: () => game.toggleMute(),
    onToggleBgm: () => game.toggleBgm(),
    onTogglePause: () => game.togglePause(),
    onToggleGrimoire: () => {
      grimoireEl.classList.toggle('collapsed');
    },
    onCycleStance: () => game.cycleCompanionStance(),
  });

  const telemetry = new TelemetryPanel(grimoireEl, {
    onInspect: (id) => game.inspectEnemyById(id),
    onUpdateGA: (partial) => game.updateGAConfig(partial),
    onExportJSON: () =>
      downloadFile('evoarena-telemetri.json', game.exportTelemetryJSON(), 'application/json'),
    onExportCSV: () =>
      downloadFile('evoarena-telemetri.csv', game.exportTelemetryCSV(), 'text/csv'),
  });

  const overlays = new OverlaysView(overlayEl, {
    onSelectHero: (h) => game.selectHero(h),
    onSelectDifficulty: (d) => game.selectDifficulty(d),
    onStartRun: () => game.startNewRun(),
    onPickCard: (id) => game.pickWaveCard(id),
    onRerollCards: () => game.rerollWaveCards(),
    onGambleShrine: (bet) => game.gambleShrine(bet),
    onLaunchNextWave: () => game.launchNextWave(),
    onPickRelic: (id) => game.pickBossRelic(id),
    onResume: () => game.togglePause(),
    onReturnTitle: () => game.returnToTitle(),
    onContinueEndless: () => game.continueEndless(),
    onExportJSON: () =>
      downloadFile('evoarena-telemetri.json', game.exportTelemetryJSON(), 'application/json'),
  });

  game = new EvoArenaGame(stageEl, (snap) => {
    hud.render(snap);
    telemetry.render(snap);
    overlays.render(snap);
  });

  stageEl.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).tagName === 'CANVAS') {
      game.pickEnemyOnCanvas(e.clientX, e.clientY);
    }
  });

  // Render floating damage numbers cleanly at display refresh rate
  const renderDamageLoop = () => {
    damageOverlay.render(game.popups, game.sceneManager);
    requestAnimationFrame(renderDamageLoop);
  };

  await game.init((loaded, total, key) => {
    const pct = Math.round((loaded / Math.max(1, total)) * 100);
    loadFill.style.width = `${pct}%`;
    loadText.textContent = `Memuat model 3D (${loaded}/${total}): ${key}.glb`;
  });

  renderDamageLoop();
  loadScreen.classList.add('done');
  window.setTimeout(() => loadScreen.remove(), 420);
}

void bootstrap();
