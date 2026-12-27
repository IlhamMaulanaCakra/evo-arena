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
  private autoFireToggleQueued = false;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private target: HTMLElement;

  constructor(target: HTMLElement) {
    this.target = target;

    this.boundKeyDown = (e) => {
      const k = (e.key || '').toLowerCase();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) || k === ' ') {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (e.code === 'Space' || e.code === 'KeyX' || k === ' ' || k === 'x') this.dashQueued = true;
        if (e.code === 'KeyC' || k === 'c') this.bombQueued = true;
        if (e.code === 'KeyQ' || k === 'q') this.stanceQueued = true;
        if (e.code === 'KeyP' || e.code === 'Escape' || k === 'p' || k === 'escape') this.pauseQueued = true;
        if (e.code === 'KeyF' || e.code === 'KeyZ' || k === 'f' || k === 'z') this.autoFireToggleQueued = true;
      }
      this.keys.add(e.code);
    };

    this.boundKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this.boundMouseMove = (e) => {
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;
      this.hasMouseMoved = true;
    };

    this.boundMouseDown = (e) => {
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.bombQueued = true;
    };

    this.boundMouseUp = (e) => {
      if (e.button === 0) this.mouseDown = false;
    };

    this.boundContextMenu = (e) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', this.boundKeyDown, true);
    window.addEventListener('keyup', this.boundKeyUp, true);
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

  consumeAutoFireToggle(): boolean {
    const v = this.autoFireToggleQueued;
    this.autoFireToggleQueued = false;
    return v;
  }

  clearTransient(): void {
    this.dashQueued = false;
    this.bombQueued = false;
    this.stanceQueued = false;
    this.pauseQueued = false;
    this.autoFireToggleQueued = false;
    this.mouseDown = false;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown, true);
    window.removeEventListener('keyup', this.boundKeyUp, true);
    this.target.removeEventListener('mousemove', this.boundMouseMove);
    this.target.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    this.target.removeEventListener('contextmenu', this.boundContextMenu);
  }
}
