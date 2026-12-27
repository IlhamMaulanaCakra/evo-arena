/** Keyboard & Mouse input state manager for 3D isometric bullet-hell controls. */
export class InputManager {
  public keys = new Set<string>();
  public mouseDown = false;
  public mouseClientX = 0;
  public mouseClientY = 0;
  public hasMouseMoved = false;

  private dashQueued = false;
  private bombQueued = false;
  private stanceQueued = false;
  private pauseQueued = false;
  private escapeQueued = false;
  private autoFireToggleQueued = false;
  private autoAimToggleQueued = false;
  private grimoireToggleQueued = false;
  private lastActionTs = new Map<string, number>();

  private allowAction(name: string, ms = 180): boolean {
    const now = performance.now();
    const prev = this.lastActionTs.get(name) ?? -1e9;
    if (now - prev < ms) return false;
    this.lastActionTs.set(name, now);
    return true;
  }

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private boundBlur: () => void;
  private target: HTMLElement;

  constructor(target: HTMLElement) {
    this.target = target;

    this.boundKeyDown = (e) => {
      const k = (e.key || '').toLowerCase();
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'Escape'].includes(e.code) ||
        k === ' ' ||
        k === 'tab' ||
        k === 'escape'
      ) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if ((e.code === 'Space' || e.code === 'KeyX' || k === ' ' || k === 'x') && this.allowAction('dash', 120)) {
          this.dashQueued = true;
        }
        if ((e.code === 'KeyC' || k === 'c') && this.allowAction('bomb', 250)) {
          this.bombQueued = true;
        }
        if ((e.code === 'KeyQ' || k === 'q') && this.allowAction('stance', 180)) {
          this.stanceQueued = true;
        }
        if ((e.code === 'KeyP' || k === 'p') && this.allowAction('pause', 200)) {
          this.pauseQueued = true;
        }
        if ((e.code === 'Escape' || k === 'escape') && this.allowAction('escape', 200)) {
          this.escapeQueued = true;
        }
        if ((e.code === 'KeyF' || e.code === 'KeyZ' || k === 'f' || k === 'z') && this.allowAction('autoFire', 180)) {
          this.autoFireToggleQueued = true;
        }
        if ((e.code === 'KeyE' || k === 'e') && this.allowAction('autoAim', 180)) {
          this.autoAimToggleQueued = true;
        }
        if ((e.code === 'Tab' || k === 'tab') && this.allowAction('grimoire', 180)) {
          this.grimoireToggleQueued = true;
        }
      }
      if (e.code) this.keys.add(e.code);
      if (k === 'w') this.keys.add('KeyW');
      if (k === 'a') this.keys.add('KeyA');
      if (k === 's') this.keys.add('KeyS');
      if (k === 'd') this.keys.add('KeyD');
      if (k === 'shift') this.keys.add('ShiftLeft');
    };

    this.boundKeyUp = (e) => {
      const k = (e.key || '').toLowerCase();
      if (e.code) this.keys.delete(e.code);
      if (k === 'w') this.keys.delete('KeyW');
      if (k === 'a') this.keys.delete('KeyA');
      if (k === 's') this.keys.delete('KeyS');
      if (k === 'd') this.keys.delete('KeyD');
      if (k === 'shift') {
        this.keys.delete('ShiftLeft');
        this.keys.delete('ShiftRight');
      }
    };

    this.boundMouseMove = (e) => {
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;
      this.hasMouseMoved = true;
    };

    this.boundMouseDown = (e) => {
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2 && this.allowAction('bomb', 250)) this.bombQueued = true;
    };

    this.boundMouseUp = (e) => {
      if (e.button === 0) this.mouseDown = false;
    };

    this.boundContextMenu = (e) => {
      e.preventDefault();
    };

    this.boundBlur = () => {
      this.keys.clear();
      this.mouseDown = false;
    };

    window.addEventListener('keydown', this.boundKeyDown, true);
    window.addEventListener('keyup', this.boundKeyUp, true);
    window.addEventListener('blur', this.boundBlur);
    this.target.addEventListener('mousemove', this.boundMouseMove);
    this.target.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    this.target.addEventListener('contextmenu', this.boundContextMenu);
  }

  getMoveVector(): { x: number; z: number } {
    let x = 0;
    let z = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  isFocusHeld(): boolean {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  consumeDash(): boolean {
    const v = this.dashQueued;
    this.dashQueued = false;
    return v;
  }

  consumeBomb(): boolean {
    const v = this.bombQueued;
    this.bombQueued = false;
    return v;
  }

  consumeStanceCycle(): boolean {
    const v = this.stanceQueued;
    this.stanceQueued = false;
    return v;
  }

  consumePause(): boolean {
    const v = this.pauseQueued;
    this.pauseQueued = false;
    return v;
  }

  consumeEscape(): boolean {
    const v = this.escapeQueued;
    this.escapeQueued = false;
    return v;
  }

  consumeAutoFireToggle(): boolean {
    const v = this.autoFireToggleQueued;
    this.autoFireToggleQueued = false;
    return v;
  }

  consumeAutoAimToggle(): boolean {
    const v = this.autoAimToggleQueued;
    this.autoAimToggleQueued = false;
    return v;
  }

  consumeGrimoireToggle(): boolean {
    const v = this.grimoireToggleQueued;
    this.grimoireToggleQueued = false;
    return v;
  }

  clearTransient(): void {
    this.dashQueued = false;
    this.bombQueued = false;
    this.stanceQueued = false;
    this.pauseQueued = false;
    this.escapeQueued = false;
    this.autoFireToggleQueued = false;
    this.autoAimToggleQueued = false;
    this.grimoireToggleQueued = false;
    this.mouseDown = false;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown, true);
    window.removeEventListener('keyup', this.boundKeyUp, true);
    window.removeEventListener('blur', this.boundBlur);
    this.target.removeEventListener('mousemove', this.boundMouseMove);
    this.target.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    this.target.removeEventListener('contextmenu', this.boundContextMenu);
  }
}
