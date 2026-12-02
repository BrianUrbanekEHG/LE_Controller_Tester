import { clamp } from './targeting.mjs';

const bindings = {
  Digit1: 'fireball', Digit2: 'slash', Digit3: 'meteor', Digit4: 'glyph',
  Space: 'dodge', KeyF: 'potion', KeyP: 'pause'
};
const gamepadButtons = { 0: 'dodge', 2: 'potion', 4: 'slash', 5: 'fireball', 6: 'glyph', 7: 'meteor', 9: 'pause' };
const controls = new Set([...Object.keys(bindings), 'KeyT', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);

function stick(x = 0, y = 0, deadZone = 0) {
  const raw = clamp(Math.hypot(x, y), 0, 1);
  const strength = raw > deadZone ? (raw - deadZone) / (1 - deadZone) : 0;
  return { raw, strength, angle: Math.atan2(y, x), active: strength > 0 };
}

export class Input {
  keys = new Set();
  actions = [];
  buttons = [];
  padIndex = null;
  r3Clicks = 0;
  pointer = null;

  constructor(canvas) {
    window.addEventListener('keydown', event => {
      if (!controls.has(event.code) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target.closest?.('input, select, button, textarea, [contenteditable]')) return;
      event.preventDefault();
      this.keys.add(event.code);
      if (!event.repeat && bindings[event.code]) this.actions.push(bindings[event.code]);
    });
    window.addEventListener('keyup', event => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });
    const readPointer = event => {
      if (!(event.buttons & 2)) return;
      const box = canvas.getBoundingClientRect();
      this.pointer = { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 };
    };
    canvas.addEventListener('pointerdown', event => {
      if (event.button === 0 || event.button === 2) canvas.focus({ preventScroll: true });
      readPointer(event);
    });
    canvas.addEventListener('pointermove', readPointer);
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    window.addEventListener('pointerup', event => { if (!(event.buttons & 2)) this.pointer = null; });
  }

  clear() {
    this.keys.clear();
    this.actions.length = 0;
    this.pointer = null;
  }

  poll(settings) {
    let connected = [];
    try {
      connected = Array.from(navigator.getGamepads?.() ?? []).filter(item => item?.connected);
    } catch {
      // Embedded hosts can restrict gamepad access. Keyboard input still works.
    }
    const pad = connected.find(item => item.mapping === 'standard');
    if ((pad?.index ?? null) !== this.padIndex) {
      this.buttons = [];
      this.r3Clicks = 0;
    }
    this.padIndex = pad?.index ?? null;
    const pressed = index => Boolean(pad?.buttons[index]?.pressed || pad?.buttons[index]?.value > .55);
    for (const [index, action] of Object.entries(gamepadButtons)) {
      const down = pressed(index);
      if (down && !this.buttons[index]) {
        this.actions.push(action);
      }
      this.buttons[index] = down;
    }
    const r3Held = pressed(11);
    if (r3Held && !this.buttons[11]) this.r3Clicks++;
    this.buttons[11] = r3Held;
    const axis = (positive, negative) => Number(this.keys.has(positive)) - Number(this.keys.has(negative));
    const shifted = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const padLeft = stick(pad?.axes[0], pad?.axes[1], settings.leftDeadZone);
    const padRight = stick(pad?.axes[2], pad?.axes[3], settings.deadZone);
    const keyLeft = stick(axis('KeyD', 'KeyA'), axis('KeyS', 'KeyW'));
    const keyRight = stick(axis('ArrowRight', 'ArrowLeft'), axis('ArrowDown', 'ArrowUp'));
    if (shifted) keyRight.strength *= .5;
    let right = keyRight.active ? keyRight : padRight;
    if (this.pointer) {
      const pointer = stick(this.pointer.x, this.pointer.y);
      right = { ...pointer, active: Math.hypot(this.pointer.x, this.pointer.y) > 2, point: this.pointer };
    }
    return {
      left: keyLeft.active ? keyLeft : padLeft, right, padLeft, padRight,
      device: pad?.id ?? connected[0]?.id ?? '',
      padStatus: pad ? 'Gamepad connected' : connected.length ? 'Controller mapping unsupported' : 'Keyboard active',
      r3Clicks: pad ? this.r3Clicks : null,
      reticleHeld: r3Held || this.keys.has('KeyT') || Boolean(this.pointer),
      actions: this.actions.splice(0)
    };
  }
}
