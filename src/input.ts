import { InputState } from './types';

export class InputController {
  private keys = new Set<string>();
  private queuedRotLeft = false;
  private queuedRotRight = false;
  private queuedPause = false;

  // Touch state
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchFire = false;

  // Gamepad edge detection
  private prevGpLb = false;
  private prevGpRb = false;
  private prevGpStart = false;

  constructor(onAnyInteraction: () => void, onMuteToggle: () => void) {
    window.addEventListener('keydown', (e) => {
      onAnyInteraction();
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!this.keys.has(code)) {
        if (code === 'KeyQ') this.queuedRotLeft = true;
        if (code === 'KeyE') this.queuedRotRight = true;
        if (code === 'KeyP' || code === 'Escape') this.queuedPause = true;
        if (code === 'KeyM') onMuteToggle();
      }
      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchFire = false;
    });
  }

  public bindTouchControls(
    stickBase: HTMLElement,
    stickKnob: HTMLElement,
    fireBtn: HTMLButtonElement,
    rotLeftBtn: HTMLButtonElement,
    rotRightBtn: HTMLButtonElement,
    onAnyInteraction: () => void
  ): void {
    let activeStickId: number | null = null;
    const maxRadius = 42;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = stickBase.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.touchMoveX = dx / maxRadius;
      this.touchMoveY = -dy / maxRadius;
    };

    const resetStick = () => {
      activeStickId = null;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      stickKnob.style.transform = 'translate(0px, 0px)';
    };

    stickBase.addEventListener('pointerdown', (e) => {
      onAnyInteraction();
      e.preventDefault();
      activeStickId = e.pointerId;
      stickBase.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    stickBase.addEventListener('pointermove', (e) => {
      if (e.pointerId === activeStickId) {
        e.preventDefault();
        updateStick(e.clientX, e.clientY);
      }
    });
    stickBase.addEventListener('pointerup', (e) => {
      if (e.pointerId === activeStickId) resetStick();
    });
    stickBase.addEventListener('pointercancel', (e) => {
      if (e.pointerId === activeStickId) resetStick();
    });

    const setFire = (v: boolean) => {
      this.touchFire = v;
      fireBtn.classList.toggle('is-active', v);
    };
    fireBtn.addEventListener('pointerdown', (e) => {
      onAnyInteraction();
      e.preventDefault();
      fireBtn.setPointerCapture(e.pointerId);
      setFire(true);
    });
    fireBtn.addEventListener('pointerup', () => setFire(false));
    fireBtn.addEventListener('pointercancel', () => setFire(false));

    rotLeftBtn.addEventListener('pointerdown', (e) => {
      onAnyInteraction();
      e.preventDefault();
      this.queuedRotLeft = true;
    });
    rotRightBtn.addEventListener('pointerdown', (e) => {
      onAnyInteraction();
      e.preventDefault();
      this.queuedRotRight = true;
    });
  }

  public sample(): InputState {
    let moveX = 0;
    let moveY = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) moveX -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) moveX += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) moveY += 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) moveY -= 1;

    let fire = this.keys.has('Space') || this.touchFire;
    let rotateLeftJustPressed = this.queuedRotLeft;
    let rotateRightJustPressed = this.queuedRotRight;
    let pauseJustPressed = this.queuedPause;

    this.queuedRotLeft = false;
    this.queuedRotRight = false;
    this.queuedPause = false;

    // Combine touch joystick
    if (Math.abs(this.touchMoveX) > 0.08) moveX = this.touchMoveX;
    if (Math.abs(this.touchMoveY) > 0.08) moveY = this.touchMoveY;

    // Poll standard Gamepad API
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads[0];
    if (gp) {
      const deadzone = 0.18;
      if (Math.abs(gp.axes[0] ?? 0) > deadzone) moveX = gp.axes[0];
      if (Math.abs(gp.axes[1] ?? 0) > deadzone) moveY = -gp.axes[1];
      if (gp.buttons[14]?.pressed) moveX = -1;
      if (gp.buttons[15]?.pressed) moveX = 1;
      if (gp.buttons[12]?.pressed) moveY = 1;
      if (gp.buttons[13]?.pressed) moveY = -1;

      if (gp.buttons[0]?.pressed || gp.buttons[2]?.pressed || gp.buttons[7]?.pressed) {
        fire = true;
      }

      const lb = Boolean(gp.buttons[4]?.pressed);
      const rb = Boolean(gp.buttons[5]?.pressed);
      const start = Boolean(gp.buttons[9]?.pressed);
      if (lb && !this.prevGpLb) rotateLeftJustPressed = true;
      if (rb && !this.prevGpRb) rotateRightJustPressed = true;
      if (start && !this.prevGpStart) pauseJustPressed = true;
      this.prevGpLb = lb;
      this.prevGpRb = rb;
      this.prevGpStart = start;
    }

    return {
      moveX: Math.max(-1, Math.min(1, moveX)),
      moveY: Math.max(-1, Math.min(1, moveY)),
      fire,
      rotateLeftJustPressed,
      rotateRightJustPressed,
      pauseJustPressed,
    };
  }
}
