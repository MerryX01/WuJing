import * as THREE from 'three';

const MAX_PARTICLES = 600;
const MAX_PER_BURST = 48;
const MAX_RINGS = 12;
const HIDDEN_Y = -10000;
const finite = (value, fallback) => (Number.isFinite(value) ? value : fallback);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const PARTICLE_PROFILES = {
  wood: {
    colors: [0x9b6739, 0xc08a50, 0x6f482c],
    gravity: -6.8, drag: 1.15, life: [0.65, 1.15], size: [0.16, 0.075],
    speed: [1.1, 3.3], lift: [1.2, 3.4], bounce: 0.22, fade: 1.2, flutter: 0,
  },
  stone: {
    colors: [0x8e9691, 0xb5b9ae, 0x656d69],
    gravity: -9.2, drag: 0.45, life: [0.7, 1.25], size: [0.13, 0.065],
    speed: [1.2, 3.6], lift: [1.1, 3.1], bounce: 0.28, fade: 1.1, flutter: 0,
  },
  blood: {
    colors: [0x8e2926, 0xc0473b, 0x631d20],
    gravity: -7.4, drag: 0.85, life: [0.45, 0.85], size: [0.14, 0.045],
    speed: [1.4, 4.2], lift: [0.7, 2.7], bounce: 0.05, fade: 1.5, flutter: 0,
  },
  spark: {
    colors: [0xffd47a, 0xff9238, 0xfff0b5],
    gravity: -3.6, drag: 1.45, life: [0.32, 0.75], size: [0.12, 0.025],
    speed: [2.2, 5.6], lift: [1.1, 4.4], bounce: 0, fade: 1.35, flutter: 0,
  },
  leaf: {
    colors: [0x6f9657, 0xa2b96b, 0x496f45],
    gravity: -1.55, drag: 2.1, life: [1.25, 2.25], size: [0.2, 0.12],
    speed: [0.65, 2.1], lift: [1.1, 2.9], bounce: 0, fade: 0.9, flutter: 2.8,
  },
  heal: {
    colors: [0x9fe6a2, 0xe5f6ae, 0x66cfa1],
    gravity: 0.85, drag: 1.15, life: [0.9, 1.55], size: [0.09, 0.19],
    speed: [0.25, 1.05], lift: [1.25, 2.5], bounce: 0, fade: 1.25, flutter: 1.2,
  },
};

const particleVertexShader = /* glsl */`
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = clamp(aSize * uPixelRatio * (340.0 / max(0.1, -viewPosition.z)), 1.0, 72.0);
  }
`;

const particleFragmentShader = /* glsl */`
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 point = gl_PointCoord - vec2(0.5);
    float radius = length(point) * 2.0;
    if (radius > 1.0 || vAlpha <= 0.001) discard;
    float softDisc = 1.0 - smoothstep(0.28, 1.0, radius);
    float highlight = 1.0 - smoothstep(0.0, 0.42, length(point - vec2(-0.13, 0.13)));
    vec3 color = min(vColor + highlight * 0.13, vec3(1.0));
    gl_FragColor = vec4(color, vAlpha * softDisc);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function copyPosition(position, target) {
  if (!position) return false;
  if (typeof position.x === 'number' && typeof position.y === 'number' && typeof position.z === 'number') {
    target.set(position.x, position.y, position.z);
  } else if (Array.isArray(position) && position.length >= 3) {
    target.set(position[0], position[1], position[2]);
  } else {
    return false;
  }
  return Number.isFinite(target.x) && Number.isFinite(target.y) && Number.isFinite(target.z);
}

export class VFXSystem {
  constructor(scene, materials = {}) {
    this.scene = scene;
    this.materials = materials && typeof materials === 'object' ? materials : {};
    this.capacity = MAX_PARTICLES;
    this._cursor = 0;
    this._ringCursor = 0;
    this._disposed = false;
    this._origin = new THREE.Vector3();
    this._color = new THREE.Color();
    this._profiles = {};

    for (const [type, profile] of Object.entries(PARTICLE_PROFILES)) {
      const materialColor = this.materials[type]?.color;
      const colors = profile.colors.map((hex) => {
        if (materialColor?.isColor) return materialColor.clone().multiplyScalar(hex === profile.colors[0] ? 0.82 : 1.08);
        return new THREE.Color(hex);
      });
      this._profiles[type] = { ...profile, colors };
    }

    this._positions = new Float32Array(this.capacity * 3);
    this._colors = new Float32Array(this.capacity * 3);
    this._sizes = new Float32Array(this.capacity);
    this._alphas = new Float32Array(this.capacity);
    this._particles = Array.from({ length: this.capacity }, () => ({
      active: false, x: 0, y: HIDDEN_Y, z: 0, vx: 0, vy: 0, vz: 0,
      floorY: 0, age: 0, life: 1, sizeA: 0, sizeB: 0, gravity: 0,
      drag: 0, bounce: 0, fade: 1, flutter: 0, phase: 0,
    }));
    for (let i = 0; i < this.capacity; i += 1) this._positions[i * 3 + 1] = HIDDEN_Y;

    this._geometry = new THREE.BufferGeometry();
    this._positionAttribute = new THREE.BufferAttribute(this._positions, 3).setUsage(THREE.DynamicDrawUsage);
    this._colorAttribute = new THREE.BufferAttribute(this._colors, 3).setUsage(THREE.DynamicDrawUsage);
    this._sizeAttribute = new THREE.BufferAttribute(this._sizes, 1).setUsage(THREE.DynamicDrawUsage);
    this._alphaAttribute = new THREE.BufferAttribute(this._alphas, 1).setUsage(THREE.DynamicDrawUsage);
    this._geometry.setAttribute('position', this._positionAttribute);
    this._geometry.setAttribute('aColor', this._colorAttribute);
    this._geometry.setAttribute('aSize', this._sizeAttribute);
    this._geometry.setAttribute('aAlpha', this._alphaAttribute);
    this._geometry.setDrawRange(0, this.capacity);

    this._material = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: Math.min(Math.max(finitePixelRatio(), 1), 2) },
      },
      vertexShader: particleVertexShader,
      fragmentShader: particleFragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      toneMapped: true,
    });
    this._points = new THREE.Points(this._geometry, this._material);
    this._points.name = 'Pooled gameplay particles';
    this._points.frustumCulled = false;
    this._points.renderOrder = 3;

    this._ringGeometry = new THREE.RingGeometry(0.86, 1, 48);
    this._ringGeometry.rotateX(-Math.PI / 2);
    this._rings = Array.from({ length: MAX_RINGS }, () => {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffcc77,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this._ringGeometry, material);
      mesh.name = 'Pooled impact ring';
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      return { mesh, material, active: false, age: 0, life: 0.55, scale: 1 };
    });

    if (scene?.add) {
      scene.add(this._points);
      for (const ring of this._rings) scene.add(ring.mesh);
    }
  }

  burst(position, type = 'wood', count = 12) {
    if (this._disposed || !copyPosition(position, this._origin)) return false;
    const profile = this._profiles[type] ?? this._profiles.wood;
    const amount = Math.min(MAX_PER_BURST, Math.max(0, Math.floor(finite(count, 12))));
    if (amount === 0) return false;
    let colorChanged = false;

    for (let i = 0; i < amount; i += 1) {
      const index = this._cursor;
      this._cursor = (this._cursor + 1) % this.capacity;
      const particle = this._particles[index];
      const offset = index * 3;
      const angle = Math.random() * Math.PI * 2;
      const radial = Math.random() * 0.22;
      const speed = THREE.MathUtils.lerp(profile.speed[0], profile.speed[1], Math.random());
      const upward = THREE.MathUtils.lerp(profile.lift[0], profile.lift[1], Math.random());

      particle.active = true;
      particle.x = this._origin.x + Math.cos(angle) * radial;
      particle.y = this._origin.y + Math.random() * 0.16;
      particle.z = this._origin.z + Math.sin(angle) * radial;
      particle.vx = Math.cos(angle) * speed;
      particle.vz = Math.sin(angle) * speed;
      particle.vy = type === 'heal' ? upward : upward * (0.55 + Math.random() * 0.45);
      if (type === 'spark') particle.vy += 0.8;
      if (type === 'blood') {
        particle.vx *= 1.15;
        particle.vz *= 1.15;
      }
      particle.floorY = this._origin.y - 0.12;
      particle.age = 0;
      particle.life = THREE.MathUtils.lerp(profile.life[0], profile.life[1], Math.random());
      particle.sizeA = profile.size[0] * (0.7 + Math.random() * 0.6);
      particle.sizeB = profile.size[1] * (0.7 + Math.random() * 0.6);
      particle.gravity = profile.gravity;
      particle.drag = profile.drag;
      particle.bounce = profile.bounce;
      particle.fade = profile.fade;
      particle.flutter = profile.flutter;
      particle.phase = Math.random() * Math.PI * 2;

      this._positions[offset] = particle.x;
      this._positions[offset + 1] = particle.y;
      this._positions[offset + 2] = particle.z;
      this._sizes[index] = particle.sizeA;
      this._alphas[index] = 1;
      this._color.copy(profile.colors[Math.floor(Math.random() * profile.colors.length)]);
      this._colors[offset] = this._color.r;
      this._colors[offset + 1] = this._color.g;
      this._colors[offset + 2] = this._color.b;
      colorChanged = true;
    }

    this._positionAttribute.needsUpdate = true;
    this._sizeAttribute.needsUpdate = true;
    this._alphaAttribute.needsUpdate = true;
    if (colorChanged) this._colorAttribute.needsUpdate = true;
    return true;
  }

  ring(position, color = 0xffcc77, scale = 1) {
    if (this._disposed || !copyPosition(position, this._origin)) return false;
    const ring = this._rings[this._ringCursor];
    this._ringCursor = (this._ringCursor + 1) % this._rings.length;
    const size = clamp(finite(scale, 1), 0.1, 8);
    ring.active = true;
    ring.age = 0;
    ring.life = 0.42 + Math.min(size, 3) * 0.08;
    ring.scale = size;
    ring.mesh.visible = true;
    ring.mesh.position.set(this._origin.x, this._origin.y + 0.035, this._origin.z);
    ring.mesh.scale.setScalar(0.16 * size);
    ring.material.color.set(clamp(finite(color, 0xffcc77), 0, 0xffffff));
    ring.material.opacity = 0.82;
    return true;
  }

  update(dt) {
    if (this._disposed) return;
    const delta = clamp(finite(dt, 0), 0, 0.1);
    if (delta <= 0) return;
    let changed = false;

    for (let index = 0; index < this.capacity; index += 1) {
      const particle = this._particles[index];
      if (!particle.active) continue;
      changed = true;
      particle.age += delta;
      if (particle.age >= particle.life) {
        particle.active = false;
        this._alphas[index] = 0;
        this._sizes[index] = 0;
        this._positions[index * 3 + 1] = HIDDEN_Y;
        continue;
      }

      const drag = Math.exp(-particle.drag * delta);
      particle.vx *= drag;
      particle.vz *= drag;
      particle.vy = particle.vy * drag + particle.gravity * delta;
      if (particle.flutter > 0) {
        const flutter = Math.sin(particle.age * 9 + particle.phase) * particle.flutter;
        particle.vx += flutter * delta;
        particle.vz += Math.cos(particle.age * 7 + particle.phase) * particle.flutter * 0.6 * delta;
      }
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      particle.z += particle.vz * delta;

      if (particle.bounce > 0 && particle.y < particle.floorY && particle.vy < 0) {
        particle.y = particle.floorY;
        particle.vy = -particle.vy * particle.bounce;
        particle.vx *= 0.62;
        particle.vz *= 0.62;
        if (Math.abs(particle.vy) < 0.18) particle.vy = 0;
      }

      const progress = particle.age / particle.life;
      const offset = index * 3;
      this._positions[offset] = particle.x;
      this._positions[offset + 1] = particle.y;
      this._positions[offset + 2] = particle.z;
      this._sizes[index] = THREE.MathUtils.lerp(particle.sizeA, particle.sizeB, progress);
      this._alphas[index] = Math.pow(1 - progress, particle.fade);
    }

    if (changed) {
      this._positionAttribute.needsUpdate = true;
      this._sizeAttribute.needsUpdate = true;
      this._alphaAttribute.needsUpdate = true;
    }

    for (const ring of this._rings) {
      if (!ring.active) continue;
      ring.age += delta;
      const progress = ring.age / ring.life;
      if (progress >= 1) {
        ring.active = false;
        ring.mesh.visible = false;
        ring.material.opacity = 0;
        continue;
      }
      const eased = 1 - Math.pow(1 - progress, 3);
      const radius = THREE.MathUtils.lerp(0.16, 1.35, eased) * ring.scale;
      ring.mesh.scale.setScalar(radius);
      ring.material.opacity = 0.82 * Math.pow(1 - progress, 1.7);
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    for (const particle of this._particles) particle.active = false;
    for (const ring of this._rings) {
      ring.active = false;
      ring.mesh.visible = false;
      if (this.scene?.remove) this.scene.remove(ring.mesh);
      ring.material.dispose();
    }
    if (this.scene?.remove) this.scene.remove(this._points);
    this._geometry.dispose();
    this._material.dispose();
    this._ringGeometry.dispose();
    this._rings.length = 0;
  }
}

function finitePixelRatio() {
  const ratio = globalThis.devicePixelRatio;
  return Number.isFinite(ratio) ? ratio : 1;
}
