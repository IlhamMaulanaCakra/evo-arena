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
  const appShellEl = document.getElementById('app-shell')!;
  const stageEl = document.getElementById('arena-stage')!;
  const stageHudEl = document.getElementById('stage-hud')!;
  const overlayEl = document.getElementById('overlay-layer')!;
  const grimoireEl = document.getElementById('grimoire-panel')!;
  const loadScreen = document.getElementById('loading-screen')!;
  const loadText = document.getElementById('loading-text')!;
  const loadFill = document.getElementById('loading-fill')!;

  const damageOverlay = new DamageNumbersOverlay(stageEl);

  let game!: EvoArenaGame;

  const isGrimoireOpen = () => !grimoireEl.classList.contains('collapsed');
  const setGrimoireOpen = (open: boolean) => {
    grimoireEl.classList.toggle('collapsed', !open);
    appShellEl.classList.toggle('grimoire-open', open);
    hud.setGrimoireOpen(open);
  };
  const toggleGrimoire = () => setGrimoireOpen(!isGrimoireOpen());

  const hud = new HudView(stageHudEl, {
    onToggleAutoAim: () => game.toggleAutoAim(),
    onToggleAutoFire: () => game.toggleAutoFire(),
    onToggleMute: () => game.toggleMute(),
    onToggleBgm: () => game.toggleBgm(),
    onTogglePause: () => game.togglePause(),
    onToggleGrimoire: toggleGrimoire,
    onCycleStance: () => game.cycleCompanionStance(),
  });

  const telemetry = new TelemetryPanel(grimoireEl, {
    onInspect: (id) => game.inspectEnemyById(id),
    onUpdateGA: (partial) => game.updateGAConfig(partial),
    onExportJSON: () =>
      downloadFile('evoarena-telemetri.json', game.exportTelemetryJSON(), 'application/json'),
    onExportCSV: () =>
      downloadFile('evoarena-telemetri.csv', game.exportTelemetryCSV(), 'text/csv'),
    onClose: () => setGrimoireOpen(false),
  });

  const overlays = new OverlaysView(overlayEl, {
    onSelectHero: (h) => game.selectHero(h),
    onSelectDifficulty: (d) => game.selectDifficulty(d),
    onStartRun: () => {
      setGrimoireOpen(false);
      game.startNewRun();
    },
    onPickCard: (id) => game.pickWaveCard(id),
    onRerollCards: () => game.rerollWaveCards(),
    onGambleShrine: (bet) => game.gambleShrine(bet),
    onLaunchNextWave: () => {
      setGrimoireOpen(false);
      game.launchNextWave();
    },
    onPickRelic: (id) => game.pickBossRelic(id),
    onResume: () => game.togglePause(),
    onReturnTitle: () => {
      setGrimoireOpen(false);
      game.returnToTitle();
    },
    onContinueEndless: () => game.continueEndless(),
    onExportJSON: () =>
      downloadFile('evoarena-telemetri.json', game.exportTelemetryJSON(), 'application/json'),
    onToggleGrimoire: toggleGrimoire,
  });

  game = new EvoArenaGame(stageEl, (snap) => {
    hud.render(snap);
    telemetry.render(snap);
    overlays.render(snap);
  });

  game.setGrimoireHooks({
    onToggle: toggleGrimoire,
    isOpen: isGrimoireOpen,
    onClose: () => setGrimoireOpen(false),
  });

  stageEl.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).tagName === 'CANVAS') {
      game.pickEnemyOnCanvas(e.clientX, e.clientY);
    }
  });

  const renderOverlayLoop = () => {
    damageOverlay.render(game.popups, game.worldHpBars, game.sceneManager);
    requestAnimationFrame(renderOverlayLoop);
  };

  await game.init((loaded, total, key) => {
    const pct = Math.round((loaded / Math.max(1, total)) * 100);
    loadFill.style.width = `${pct}%`;
    loadText.textContent = `Memuat model 3D (${loaded}/${total}): ${key}.glb`;
  });

  renderOverlayLoop();
  loadScreen.classList.add('done');
  window.setTimeout(() => loadScreen.remove(), 420);
}

void bootstrap();
