export function isTouchDevice(coarsePointer = false, maxTouchPoints = 0) {
  return Boolean(coarsePointer || maxTouchPoints > 0);
}

export function joystickVector(deltaX, deltaY, radius) {
  const length = Math.hypot(deltaX, deltaY);
  if (!Number.isFinite(length) || length < 0.001) return { x: 0, y: 0 };
  const scale = length > radius ? radius / length : 1;
  return { x: deltaX * scale / radius, y: deltaY * scale / radius };
}

export class MobileControls {
  constructor({ root, canvas, action, move, look, sprint }) {
    this.root = root;
    this.canvas = canvas;
    this.callbacks = { action, move, look, sprint };
    this.movePointer = null;
    this.lookPointer = null;
    this.lastLook = null;
    this.moveValue = { x: 0, y: 0 };
    this.sprinting = false;
    this.stick = root.querySelector('#move-stick');
    this.knob = root.querySelector('#move-knob');
    root.querySelectorAll('[data-mobile-action]').forEach((button) => {
      button.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        button.setPointerCapture?.(event.pointerId);
        this.press(button.dataset.mobileAction, button);
      });
      button.addEventListener('click', (event) => {
        if (event.detail === 0) this.press(button.dataset.mobileAction, button);
      });
    });
    this.bindJoystick();
    this.bindLook();
  }

  bindJoystick() {
    this.stick.addEventListener('pointerdown', (event) => {
      if (this.movePointer !== null || event.button !== 0) return;
      event.preventDefault();
      this.movePointer = event.pointerId;
      this.stick.setPointerCapture?.(event.pointerId);
      this.updateMove(event);
    });
    this.stick.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.movePointer) return;
      event.preventDefault();
      this.updateMove(event);
    });
    const release = (event) => {
      if (event.pointerId !== this.movePointer) return;
      this.movePointer = null;
      this.resetMove();
    };
    this.stick.addEventListener('pointerup', release);
    this.stick.addEventListener('pointercancel', release);
    this.stick.addEventListener('lostpointercapture', release);
  }

  updateMove(event) {
    const rect = this.stick.getBoundingClientRect();
    const radius = rect.width * 0.32;
    const value = joystickVector(event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2, radius);
    this.moveValue = value;
    this.knob.style.transform = `translate(calc(-50% + ${value.x * radius}px), calc(-50% + ${value.y * radius}px))`;
    this.stick.classList.add('active');
    this.callbacks.move?.(value.x, value.y);
  }

  resetMove() {
    this.moveValue = { x: 0, y: 0 };
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.stick.classList.remove('active');
    this.callbacks.move?.(0, 0);
  }

  bindLook() {
    this.canvas.addEventListener('pointerdown', (event) => {
      if (this.lookPointer !== null || !['touch', 'pen'].includes(event.pointerType)) return;
      event.preventDefault();
      this.lookPointer = event.pointerId;
      this.lastLook = { x: event.clientX, y: event.clientY };
      this.canvas.setPointerCapture?.(event.pointerId);
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.lookPointer || !this.lastLook) return;
      event.preventDefault();
      const deltaX = event.clientX - this.lastLook.x;
      const deltaY = event.clientY - this.lastLook.y;
      this.lastLook = { x: event.clientX, y: event.clientY };
      this.callbacks.look?.(deltaX, deltaY);
    });
    const release = (event) => {
      if (event.pointerId !== this.lookPointer) return;
      this.lookPointer = null;
      this.lastLook = null;
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
    this.canvas.addEventListener('lostpointercapture', release);
  }

  press(action, button) {
    if (action === 'sprint') {
      this.sprinting = !this.sprinting;
      button.classList.toggle('active', this.sprinting);
      button.setAttribute('aria-pressed', String(this.sprinting));
      this.callbacks.sprint?.(this.sprinting);
      return;
    }
    this.callbacks.action?.(action);
  }

  reset() {
    this.movePointer = null;
    this.lookPointer = null;
    this.lastLook = null;
    this.sprinting = false;
    this.resetMove();
    const sprint = this.root.querySelector('[data-mobile-action="sprint"]');
    sprint?.classList.remove('active');
    sprint?.setAttribute('aria-pressed', 'false');
    this.callbacks.sprint?.(false);
  }
}
