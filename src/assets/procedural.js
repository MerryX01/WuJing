import * as THREE from 'three';

// All assets are local, deterministic and share the palette created by createMaterials.
const TAU = Math.PI * 2;
let palette;
let textureRenderer;

function randomFrom(seed = 1) {
  let state = (Number(seed) || 1) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function canvasTexture(size, draw, repeat = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  draw(context, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = textureRenderer?.capabilities.getMaxAnisotropy?.() || 1;
  return texture;
}

function noisyTexture(base, contrast, seed, painter) {
  return canvasTexture(256, (context, size) => {
    const random = randomFrom(seed);
    const image = context.createImageData(size, size);
    for (let i = 0; i < image.data.length; i += 4) {
      const grain = (random() - 0.5) * contrast;
      image.data[i] = base[0] + grain;
      image.data[i + 1] = base[1] + grain;
      image.data[i + 2] = base[2] + grain;
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    painter?.(context, size, random);
  }, 4);
}

export function createMaterials(renderer = null) {
  if (renderer) {
    textureRenderer = renderer;
    if (palette) Object.values(palette).forEach((material) => {
      for (const value of Object.values(material)) if (value?.isTexture) value.anisotropy = renderer.capabilities.getMaxAnisotropy();
    });
  }
  if (palette) return palette;
  const groundMap = noisyTexture([104, 111, 79], 42, 11, (context, size, random) => {
    for (let i = 0; i < 420; i++) {
      context.fillStyle = `rgba(52,61,40,${0.08 + random() * 0.2})`;
      context.beginPath();
      context.ellipse(random() * size, random() * size, 1 + random() * 5, 0.5 + random() * 2, random() * TAU, 0, TAU);
      context.fill();
    }
  });
  const barkMap = noisyTexture([92, 66, 45], 34, 21, (context, size, random) => {
    for (let i = 0; i < 95; i++) {
      const x = random() * size;
      context.strokeStyle = `rgba(${random() > 0.5 ? '32,24,18' : '160,126,78'},${0.12 + random() * 0.3})`;
      context.lineWidth = 0.5 + random() * 2;
      context.beginPath();
      context.moveTo(x, -5);
      context.bezierCurveTo(x + random() * 8, size * 0.3, x - random() * 8, size * 0.7, x + random() * 4, size + 5);
      context.stroke();
    }
  });
  const woodMap = noisyTexture([132, 101, 63], 30, 37, (context, size, random) => {
    for (let i = 0; i < 60; i++) {
      const y = random() * size;
      context.strokeStyle = `rgba(62,40,23,${0.08 + random() * 0.18})`;
      context.lineWidth = 0.4 + random();
      context.beginPath();
      context.moveTo(0, y);
      context.bezierCurveTo(size * 0.3, y + random() * 5, size * 0.7, y - random() * 5, size, y + random() * 3);
      context.stroke();
    }
    for (let i = 0; i < 7; i++) {
      const x = random() * size, y = random() * size;
      context.strokeStyle = 'rgba(48,32,22,.28)';
      context.beginPath();
      context.ellipse(x, y, 2 + random() * 4, 10 + random() * 18, 0, 0, TAU);
      context.stroke();
    }
  });
  const clothMap = noisyTexture([164, 153, 119], 18, 44, (context, size) => {
    context.strokeStyle = 'rgba(55,49,37,.09)';
    context.lineWidth = 1;
    for (let i = 0; i < size; i += 4) {
      context.beginPath(); context.moveTo(i, 0); context.lineTo(i, size); context.stroke();
      context.beginPath(); context.moveTo(0, i); context.lineTo(size, i); context.stroke();
    }
  });
  const stoneMap = noisyTexture([126, 129, 116], 38, 51, (context, size, random) => {
    for (let i = 0; i < 26; i++) {
      context.strokeStyle = 'rgba(48,53,48,.18)';
      context.lineWidth = 0.5 + random();
      context.beginPath();
      const y = random() * size;
      context.moveTo(0, y);
      context.lineTo(size * random(), y + random() * 12);
      context.lineTo(size, y - random() * 10);
      context.stroke();
    }
  });
  const rippleMap = noisyTexture([126, 148, 144], 26, 62, (context, size, random) => {
    for (let i = 0; i < 32; i++) {
      context.strokeStyle = 'rgba(225,235,218,.16)';
      context.beginPath();
      context.ellipse(random() * size, random() * size, 8 + random() * 28, 1 + random() * 3, 0, 0, TAU);
      context.stroke();
    }
  });
  const standard = (options) => new THREE.MeshStandardMaterial({ roughness: 0.88, ...options });
  palette = {
    ground: standard({ color: 0xb7bea0, map: groundMap, vertexColors: true, roughness: 1 }),
    bark: standard({ color: 0x8d7152, map: barkMap, vertexColors: true, flatShading: true }),
    leaf: standard({ color: 0x668368, vertexColors: true, side: THREE.DoubleSide, roughness: 0.96 }),
    leafDark: standard({ color: 0x365845, vertexColors: true, side: THREE.DoubleSide, roughness: 1 }),
    rock: standard({ color: 0xa5aaa0, map: stoneMap, vertexColors: true, flatShading: true, roughness: 0.98 }),
    wood: standard({ color: 0xa88860, map: woodMap, vertexColors: true }),
    plank: standard({ color: 0xbaa17c, map: woodMap, vertexColors: true }),
    stone: standard({ color: 0xb3b2a2, map: stoneMap, vertexColors: true, flatShading: true }),
    cloth: standard({ color: 0xc6b997, map: clothMap, side: THREE.DoubleSide }),
    skin: standard({ color: 0xc49370, roughness: 0.78 }),
    hair: standard({ color: 0x282a25, roughness: 0.92 }),
    metal: standard({ color: 0x89938d, metalness: 0.72, roughness: 0.46, vertexColors: true }),
    leather: standard({ color: 0x654732, map: barkMap, roughness: 0.82 }),
    water: new THREE.MeshPhysicalMaterial({ color: 0x547f7c, roughness: 0.24, metalness: 0.08, transparent: true, opacity: 0.78, clearcoat: 0.8, bumpMap: rippleMap, bumpScale: 0.08, depthWrite: false, side: THREE.DoubleSide }),
    roof: standard({ color: 0x58625a, map: stoneMap, vertexColors: true, flatShading: true, side: THREE.DoubleSide }),
    ember: standard({ color: 0xffa347, emissive: 0xff6b20, emissiveIntensity: 3.2, roughness: 0.7 }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffc66e, transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide }),
  };
  palette.water.userData.isWater = true;
  return palette;
}

function materials() { return createMaterials(); }
const vector = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const geometryCache = new Map();

function cachedGeometry(key, factory) {
  if (!geometryCache.has(key)) geometryCache.set(key, factory());
  return geometryCache.get(key);
}

function primitive(kind, dimensions, material, segments = 8) {
  const key = `${kind}:${dimensions.join(',')}:${segments}`;
  const geometry = cachedGeometry(key, () => {
    if (kind === 'box') return new THREE.BoxGeometry(...dimensions);
    if (kind === 'sphere') return new THREE.SphereGeometry(dimensions[0], segments, Math.max(6, segments / 2));
    if (kind === 'cylinder') return new THREE.CylinderGeometry(...dimensions, segments);
    if (kind === 'cone') return new THREE.ConeGeometry(...dimensions, segments);
    return new THREE.TorusGeometry(...dimensions, 6, segments);
  });
  return new THREE.Mesh(geometry, material);
}

function mesh(parent, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(...position);
  if (rotation) object.rotation.set(...rotation);
  if (scale) object.scale.set(...scale);
  object.castShadow = material !== materials().water;
  object.receiveShadow = material !== materials().water;
  parent.add(object);
  return object;
}

function attach(parent, object, position, rotation) {
  if (position) object.position.set(...position);
  if (rotation) object.rotation.set(...rotation);
  object.castShadow = object.receiveShadow = object.material !== materials().water;
  parent.add(object);
  return object;
}

function box(parent, size, material, position, rotation) {
  return attach(parent, primitive('box', size, material), position, rotation);
}

function cylinder(parent, radii, height, material, position, rotation, segments = 8) {
  return attach(parent, primitive('cylinder', [...radii, height], material, segments), position, rotation);
}

function sphere(parent, radius, material, position, scale, segments = 10) {
  const object = attach(parent, primitive('sphere', [radius], material, segments), position);
  object.scale.set(...(scale || [1, 1, 1]));
  return object;
}

function group(parent, name, position = [0, 0, 0]) {
  const object = new THREE.Group();
  object.name = name;
  object.position.set(...position);
  parent.add(object);
  return object;
}

function beam(parent, start, end, width, depth, material) {
  const a = vector(...start), b = vector(...end);
  const object = box(parent, [width, a.distanceTo(b), depth], material);
  object.position.copy(a).add(b).multiplyScalar(0.5);
  object.quaternion.setFromUnitVectors(vector(0, 1, 0), b.sub(a).normalize());
  return object;
}

function coloredGeometry(geometry, low, high, seed = 1) {
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const random = randomFrom(seed), color = new THREE.Color();
  const colors = new Float32Array(source.attributes.position.count * 3);
  for (let i = 0; i < source.attributes.position.count; i += 3) {
    color.set(low).lerp(new THREE.Color(high), random());
    for (let j = 0; j < 3; j++) color.toArray(colors, (i + j) * 3);
  }
  source.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return source;
}

function mergeColored(entries) {
  const positions = [], normals = [], colors = [];
  const matrix = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3();
  for (const entry of entries) {
    const geometry = entry.geometry.index ? entry.geometry.toNonIndexed() : entry.geometry.clone();
    matrix.compose(vector(...(entry.position || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(entry.rotation || [0, 0, 0]))), vector(...(entry.scale || [1, 1, 1])));
    normalMatrix.getNormalMatrix(matrix);
    geometry.applyMatrix4(matrix);
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const p = geometry.attributes.position, n = geometry.attributes.normal;
    const random = randomFrom(entry.seed || 1), color = new THREE.Color(entry.low || 0x526c46).lerp(new THREE.Color(entry.high || 0x8b9b68), random());
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      const v = vector().fromBufferAttribute(n, i).applyMatrix3(normalMatrix).normalize();
      normals.push(v.x, v.y, v.z);
      colors.push(color.r, color.g, color.b);
    }
    geometry.dispose();
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  result.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  result.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  result.computeBoundingSphere();
  return result;
}

function crownLayer(radius, height, y, sides, seed) {
  const random = randomFrom(seed), positions = [], colors = [], color = new THREE.Color();
  const ring = Array.from({ length: sides }, (_, i) => {
    const angle = i / sides * TAU, r = radius * (0.82 + random() * 0.3);
    return [Math.cos(angle) * r, y + (random() - 0.5) * height * 0.22, Math.sin(angle) * r];
  });
  for (let i = 0; i < sides; i++) {
    const a = ring[i], b = ring[(i + 1) % sides];
    positions.push(0, y + height * 0.6, 0, b[0], b[1], b[2], a[0], a[1], a[2]);
    for (let j = 0; j < 3; j++) {
      color.setHSL(0.29 + random() * 0.035, 0.2 + random() * 0.14, 0.23 + random() * 0.11);
      colors.push(color.r, color.g, color.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function branchGeometry(start, end, radius) {
  const a = vector(...start), b = vector(...end), length = a.distanceTo(b);
  const geometry = new THREE.CylinderGeometry(radius * 0.45, radius, length, 6);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(vector(0, 1, 0), b.clone().sub(a).normalize());
  geometry.applyQuaternion(quaternion);
  geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return geometry;
}

export function createPine(seed = 1) {
  const root = new THREE.Group(), random = randomFrom(seed), m = materials();
  root.name = 'Layered frontier pine';
  const height = 5.2 + random() * 2.6;
  const trunk = coloredGeometry(new THREE.CylinderGeometry(0.15, 0.38 + random() * 0.1, height, 7, 3), 0x594631, 0x927754, seed);
  const trunkPosition = trunk.attributes.position;
  for (let i = 0; i < trunkPosition.count; i++) {
    trunkPosition.setX(i, trunkPosition.getX(i) + Math.sin(trunkPosition.getY(i) * 1.7 + seed) * 0.045);
  }
  trunk.computeVertexNormals();
  mesh(root, trunk, m.bark, [0, height / 2, 0]);
  const branches = [], crowns = [];
  const levels = 6;
  for (let i = 0; i < levels; i++) {
    const t = i / (levels - 1), y = 1.65 + t * (height - 2.15), radius = (1.85 - t * 1.25) * (0.85 + random() * 0.28);
    crowns.push(crownLayer(radius, 1.25 - t * 0.48, y, 7 + i % 3, seed + i * 17));
    const count = i < 2 ? 5 : 7;
    for (let j = 0; j < count; j++) {
      const angle = j / count * TAU + i * 0.63 + random() * 0.24;
      const start = [0, y + 0.24, 0], end = [Math.cos(angle) * radius * 0.88, y - 0.08, Math.sin(angle) * radius * 0.88];
      branches.push(branchGeometry(start, end, 0.045 + (1 - t) * 0.045));
    }
  }
  mesh(root, mergeColored(branches.map((geometry, i) => ({ geometry, low: 0x5b4732, high: 0x8d6c47, seed: seed + i }))), m.bark);
  mesh(root, mergeColored(crowns.map((geometry, i) => ({ geometry, low: 0x294c3b, high: 0x5c7956, seed: seed + i * 31 }))), m.leafDark);
  const rootFlare = coloredGeometry(new THREE.ConeGeometry(0.62, 0.5, 7), 0x493d2d, 0x6a583e, seed);
  mesh(root, rootFlare, m.bark, [0, 0.2, 0], [Math.PI, 0, 0], [1, 1, 0.7]);
  root.userData.sway = root;
  root.userData.height = height;
  return root;
}

export function createTree(kind = 'pine', seed = 1) {
  if (kind === 'broadleaf') return createBroadleaf(seed);
  return createPine(seed);
}

function createBroadleaf(seed) {
  const root = new THREE.Group(), random = randomFrom(seed), m = materials();
  root.name = 'Layered broadleaf tree';
  const height = 4.4 + random() * 1.7;
  const trunk = coloredGeometry(new THREE.CylinderGeometry(0.19, 0.43, height * 0.72, 7, 2), 0x5d4834, 0x9a7954, seed);
  mesh(root, trunk, m.bark, [0, height * 0.36, 0]);
  const branches = [], crowns = [], clusters = 9;
  for (let i = 0; i < 7; i++) {
    const angle = i / 7 * TAU + random() * 0.4;
    const end = [Math.cos(angle) * (0.7 + random()), height * 0.68 + random() * 0.65, Math.sin(angle) * (0.7 + random())];
    branches.push(branchGeometry([0, height * 0.46, 0], end, 0.1));
    branches.push(branchGeometry(end, [end[0] * 1.35, end[1] + 0.5, end[2] * 1.35], 0.045));
  }
  for (let i = 0; i < clusters; i++) {
    const angle = i / clusters * TAU + random() * 0.5, radius = i < 3 ? 0.35 : 1 + random() * 0.65;
    crowns.push({
      geometry: new THREE.IcosahedronGeometry(0.85 + random() * 0.35, 1),
      position: [Math.cos(angle) * radius, height * 0.76 + random() * 1.1, Math.sin(angle) * radius],
      scale: [1.15 + random() * 0.4, 0.75 + random() * 0.35, 1 + random() * 0.4],
      rotation: [random(), random(), random()], low: 0x496d43, high: 0x91a260, seed: seed + i * 13,
    });
  }
  mesh(root, mergeColored(branches.map((geometry, i) => ({ geometry, low: 0x5c4733, high: 0x95724d, seed: seed + i }))), m.bark);
  mesh(root, mergeColored(crowns), m.leaf);
  for (let i = 0; i < 4; i++) {
    const angle = i * TAU / 4;
    mesh(root, branchGeometry([0, 0.18, 0], [Math.cos(angle) * 0.8, 0.035, Math.sin(angle) * 0.8], 0.12), m.bark);
  }
  root.userData.sway = root;
  root.userData.height = height + 1.2;
  return root;
}

export function createRock(seed = 1) {
  const root = new THREE.Group(), random = randomFrom(seed), m = materials();
  root.name = 'Weathered limestone outcrop';
  const count = 2 + Math.floor(random() * 3);
  for (let i = 0; i < count; i++) {
    const size = i === 0 ? 0.85 : 0.24 + random() * 0.42;
    const geometry = new THREE.IcosahedronGeometry(size, 1);
    const p = geometry.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const variation = 0.82 + random() * 0.32;
      p.setXYZ(j, p.getX(j) * variation, Math.max(-size * 0.48, p.getY(j) * variation), p.getZ(j) * variation);
    }
    geometry.computeVertexNormals();
    mesh(root, coloredGeometry(geometry, 0x777e75, 0xb5b7a5, seed + i * 19), m.rock,
      [i ? (random() - 0.5) * 1.3 : 0, size * 0.58, i ? (random() - 0.5) * 1.1 : 0], [random() * 0.2, random() * TAU, random() * 0.15], [1, 0.75 + random() * 0.4, 0.8 + random() * 0.5]);
    if (i === 0) {
      const moss = coloredGeometry(new THREE.IcosahedronGeometry(size * 0.72, 1), 0x445b36, 0x71804b, seed + 99);
      mesh(root, moss, m.leafDark, [0.08, size * 0.75, 0], [0, random() * TAU, 0], [1, 0.16, 0.8]);
    }
  }
  return root;
}

function makeFace(parent, m, position, scale = 1, style = 'frontier') {
  const face = group(parent, 'Face', position);
  sphere(face, 0.145, m.skin, [0, 0, 0], [0.9, 1.12, 0.84], 12);
  sphere(face, 0.112, m.skin, [0, -0.083, 0.025], [0.88, 0.72, 0.86], 10);
  for (const side of [-1, 1]) {
    sphere(face, 0.035, m.skin, [side * 0.139, -0.004, 0], [0.55, 1, 0.62], 8);
    sphere(face, 0.018, m.hair, [side * 0.055, 0.025, 0.121], [1, 0.72, 0.48], 8);
    box(face, [0.062, 0.012, 0.015], m.hair, [side * 0.056, 0.06, 0.123], [0, 0, side * -0.1]);
  }
  mesh(face, new THREE.ConeGeometry(0.025, 0.082, 5), m.skin, [0, -0.021, 0.139], [Math.PI / 2, 0, 0]);
  box(face, [0.064, 0.009, 0.008], m.leather, [0, -0.085, 0.115]);
  sphere(face, 0.15, m.hair, [0, 0.085, -0.018], [1.02, 0.66, 0.94], 12);
  if (style === 'trader') {
    cylinder(face, [0.19, 0.2], 0.035, m.cloth, [0, 0.15, 0], null, 12);
    cylinder(face, [0.11, 0.13], 0.13, m.cloth, [0, 0.215, 0], null, 10);
  } else {
    sphere(face, 0.07, m.hair, [0, 0.185, -0.09], [1, 0.85, 1], 8);
    cylinder(face, [0.018, 0.018], 0.13, m.wood, [0, 0.19, -0.09], [0, 0, 0.3], 6);
  }
  face.scale.setScalar(scale);
  return face;
}

function makeHumanoid(role = 'player') {
  const root = new THREE.Group(), m = materials(), parts = {};
  root.name = role === 'player' ? 'Frontier survivor' : `${role} NPC`;
  const trader = role === 'trader', worker = role !== 'player';
  const tunic = trader ? m.cloth : coloredMaterial(worker ? 0x66705a : 0x536554, m.cloth);
  const trim = trader ? m.leather : coloredMaterial(0x8d7550, m.cloth);
  parts.body = group(root, 'Waist and torso');
  mesh(parts.body, new THREE.CylinderGeometry(0.225, 0.19, 0.46, 8), tunic, [0, 1.19, 0], null, [1, 1, 0.72]);
  mesh(parts.body, new THREE.CylinderGeometry(0.31, 0.245, 0.28, 8), tunic, [0, 0.91, 0], null, [1, 1, 0.76]);
  box(parts.body, [0.44, 0.055, 0.34], trim, [0, 1.0, 0]);
  box(parts.body, [0.5, 0.075, 0.34], m.leather, [0, 1.045, 0.015]);
  box(parts.body, [0.09, 0.075, 0.025], m.metal, [0.015, 1.045, 0.195]);
  box(parts.body, [0.035, 0.43, 0.018], trim, [0, 1.24, 0.175]);
  for (let i = 0; i < 3; i++) sphere(parts.body, 0.014, m.metal, [0, 1.34 - i * 0.09, 0.191], [1, 1, 0.5], 6);
  if (!trader) {
    box(parts.body, [0.16, 0.36, 0.035], m.leather, [-0.115, 1.24, 0.184], [0, 0, -0.16]);
    box(parts.body, [0.16, 0.36, 0.035], m.leather, [0.115, 1.24, 0.184], [0, 0, 0.16]);
    beam(parts.body, [-0.22, 1.42, 0.14], [0.2, 1.06, 0.19], 0.038, 0.025, m.leather);
  }
  cylinder(parts.body, [0.105, 0.11], 0.13, m.skin, [0, 1.51, 0], null, 8);
  parts.head = makeFace(parts.body, m, [0, 1.69, 0], 1, trader ? 'trader' : 'frontier');
  if (trader) {
    sphere(parts.body, 0.19, m.leather, [-0.27, 1.16, -0.02], [0.7, 1, 0.5], 8);
    beam(parts.body, [-0.22, 1.42, -0.03], [-0.34, 1.04, 0.06], 0.035, 0.025, m.leather);
    for (let i = 0; i < 3; i++) sphere(parts.body, 0.035, i === 1 ? m.metal : m.wood, [-0.28 + i * 0.045, 0.98, 0.07], [1, 1, 0.6], 6);
  }
  for (const [name, side] of [['leftArm', -1], ['rightArm', 1]]) {
    const arm = group(root, name, [side * 0.285, 1.4, 0]);
    sphere(arm, 0.145, tunic, [0, -0.04, 0], [1.05, 0.8, 0.9], 10);
    cylinder(arm, [0.078, 0.095], 0.27, tunic, [side * 0.012, -0.2, 0], [0, 0, side * 0.07], 7);
    cylinder(arm, [0.069, 0.074], 0.24, trader ? m.skin : tunic, [side * 0.02, -0.435, 0.01], [0, 0, side * 0.04], 7);
    cylinder(arm, [0.082, 0.082], 0.055, trim, [side * 0.02, -0.345, 0.01], null, 7);
    sphere(arm, 0.078, m.skin, [side * 0.024, -0.59, 0.015], [0.78, 1.08, 0.7], 8);
    parts[name] = arm;
  }
  for (const [name, side] of [['leftLeg', -1], ['rightLeg', 1]]) {
    const leg = group(root, name, [side * 0.125, 0.91, 0]);
    cylinder(leg, [0.105, 0.13], 0.39, tunic, [0, -0.2, 0], null, 7);
    cylinder(leg, [0.086, 0.09], 0.36, trader ? m.cloth : m.leather, [0, -0.54, 0], null, 7);
    cylinder(leg, [0.095, 0.095], 0.075, trim, [0, -0.4, 0], null, 7);
    sphere(leg, 0.105, m.leather, [0, -0.775, 0.055], [0.82, 0.55, 1.4], 8);
    box(leg, [0.17, 0.035, 0.27], m.wood, [0, -0.845, 0.065]);
    parts[name] = leg;
  }
  const weaponMount = group(parts.rightArm, 'Weapon grip', [0.025, -0.59, 0.025]);
  weaponMount.rotation.set(-0.12, 0, -0.08);
  parts.tool = weaponMount;
  root.userData.parts = parts;
  return { group: root, parts, weaponMount, role };
}

function coloredMaterial(color, source) {
  const key = `tint:${color}:${source.uuid}`;
  if (!palette[key]) {
    const material = source.clone();
    material.color.set(color);
    palette[key] = material;
  }
  return palette[key];
}

export function createPlayer() { return makeHumanoid('player'); }
export function createNPC(role = 'worker') {
  const character = makeHumanoid(role === 'player' ? 'worker' : role);
  if (role === 'woodcutter' || role === 'worker') {
    const m = materials();
    box(character.parts.body, [0.15, 0.19, 0.04], m.metal, [0.245, 1.13, 0.2], [0, 0, 0.16]);
    cylinder(character.parts.body, [0.025, 0.035], 0.4, m.wood, [-0.29, 1.12, -0.06], [0, 0, -0.22], 6);
    box(character.parts.body, [0.18, 0.12, 0.05], m.metal, [-0.335, 1.31, -0.06], [0, 0, -0.22]);
  }
  return character;
}

export function createWolf() {
  const root = new THREE.Group(), m = materials(), parts = {};
  root.name = 'Frontier wolf';
  const fur = coloredMaterial(0x777b6c, m.cloth), dark = coloredMaterial(0x3f4941, m.cloth), pale = coloredMaterial(0xb5ad92, m.cloth);
  // The controller animates this pivot around y=0; anatomy stays in child coordinates.
  parts.body = group(root, 'Body');
  sphere(parts.body, 0.5, fur, [0, 0.82, 0], [0.68, 0.72, 1.48], 12);
  sphere(parts.body, 0.36, dark, [0, 0.95, -0.18], [0.85, 0.65, 1.1], 10);
  sphere(parts.body, 0.3, pale, [0, 0.67, 0.15], [0.8, 0.65, 1.25], 10);
  parts.head = group(root, 'Head', [0, 1.03, 0.71]);
  sphere(parts.head, 0.27, fur, [0, 0, 0], [0.9, 0.92, 1.12], 10);
  sphere(parts.head, 0.2, pale, [0, -0.08, 0.22], [0.75, 0.62, 1.15], 9);
  sphere(parts.head, 0.075, dark, [0, -0.035, 0.39], [0.9, 0.66, 1], 8);
  for (const side of [-1, 1]) {
    mesh(parts.head, new THREE.ConeGeometry(0.115, 0.29, 4), dark, [side * 0.16, 0.24, -0.015], [0.06, 0, side * -0.16]);
    mesh(parts.head, new THREE.ConeGeometry(0.065, 0.17, 4), m.leather, [side * 0.16, 0.25, 0.012], [0.06, 0, side * -0.16]);
    sphere(parts.head, 0.026, m.ember, [side * 0.12, 0.045, 0.22], [1, 0.8, 0.6], 8);
  }
  parts.legs = [];
  for (const z of [-0.43, 0.43]) for (const side of [-1, 1]) {
    const hip = group(root, 'Joint leg', [side * 0.23, 0.75, z]);
    cylinder(hip, [0.095, 0.075], 0.34, fur, [0, -0.16, 0], [0, 0, side * 0.04], 7);
    const knee = group(hip, 'Knee', [0, -0.32, z > 0 ? 0.035 : -0.035]);
    sphere(knee, 0.085, fur, [0, 0, 0], [1, 1, 1], 8);
    cylinder(knee, [0.06, 0.045], 0.31, dark, [0, -0.15, 0], [0.08, 0, 0], 6);
    sphere(knee, 0.072, pale, [0, -0.32, 0.055], [0.8, 0.55, 1.3], 8);
    parts.legs.push(hip);
    hip.userData.knee = knee;
  }
  parts.tail = group(parts.body, 'Tail', [0, 0.85, -0.63]);
  cylinder(parts.tail, [0.04, 0.13], 0.65, fur, [0, -0.16, -0.23], [-0.95, 0, 0], 7);
  sphere(parts.tail, 0.08, dark, [0, -0.41, -0.5], [0.8, 1.2, 1], 8);
  return { group: root, parts };
}

export function createWeapon(type = 'axe') {
  const root = new THREE.Group(), m = materials();
  root.name = type === 'pick' ? 'Iron pick' : 'Iron axe';
  cylinder(root, [0.026, 0.034], 0.88, m.wood, [0, 0.35, 0], null, 7);
  cylinder(root, [0.041, 0.041], 0.15, m.leather, [0, 0.16, 0], null, 7);
  for (let i = 0; i < 5; i++) cylinder(root, [0.043, 0.043], 0.012, m.leather, [0, 0.105 + i * 0.027, 0], null, 7);
  if (type === 'pick') {
    const curve = new THREE.CatmullRomCurve3([vector(-0.32, 0.81, 0), vector(0, 0.86, 0), vector(0.32, 0.81, 0)]);
    mesh(root, new THREE.TubeGeometry(curve, 12, 0.035, 5, false), m.metal);
    cylinder(root, [0.07, 0.055], 0.13, m.metal, [0, 0.77, 0], null, 7);
  } else {
    const shape = new THREE.Shape();
    shape.moveTo(-0.035, 0.08); shape.lineTo(0.25, 0.07); shape.lineTo(0.36, -0.04); shape.lineTo(0.3, -0.2); shape.lineTo(0.06, -0.16); shape.lineTo(-0.035, -0.08); shape.closePath();
    mesh(root, new THREE.ExtrudeGeometry(shape, { depth: 0.065, bevelEnabled: true, bevelSize: 0.009, bevelThickness: 0.009, bevelSegments: 1 }), m.metal, [0.015, 0.72, -0.032]);
    box(root, [0.12, 0.12, 0.11], m.metal, [0, 0.75, 0]);
    mesh(root, new THREE.ConeGeometry(0.038, 0.12, 5), m.metal, [-0.11, 0.75, 0], [0, 0, Math.PI / 2]);
  }
  root.userData.type = type;
  return root;
}

function roofGeometry(width, depth, rise) {
  const w = width / 2, d = depth / 2;
  const positions = [
    -w, 0, -d, 0, rise, -d, 0, rise, d, -w, 0, -d, 0, rise, d, -w, 0, d,
    w, 0, d, 0, rise, d, 0, rise, -d, w, 0, d, 0, rise, -d, w, 0, -d,
    -w, 0, -d, w, 0, -d, 0, rise, -d, w, 0, d, -w, 0, d, 0, rise, d,
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([
    0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
  ], 2));
  geometry.computeVertexNormals();
  return geometry;
}

function addRoof(parent, width, depth, eave, rise, m) {
  const roof = group(parent, 'Tiled gable roof', [0, eave, 0]);
  mesh(roof, roofGeometry(width + 0.5, depth + 0.55, rise), m.roof);
  const slope = Math.atan2(rise, width / 2), length = Math.hypot(width / 2 + 0.25, rise);
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
    const z = -depth / 2 - 0.25 + i * (depth + 0.5) / 8;
    beam(roof, [side * 0.015, rise + 0.035, z], [side * (width / 2 + 0.25), 0.035, z], 0.055, 0.075, m.roof);
  }
  beam(roof, [0, rise + 0.07, -depth / 2 - 0.32], [0, rise + 0.07, depth / 2 + 0.32], 0.14, 0.12, m.wood);
  roof.userData.slope = slope;
  roof.userData.slopeLength = length;
  return roof;
}

function addWindow(parent, position, width = 0.65, height = 0.7, rotationY = 0) {
  const m = materials(), window = group(parent, 'Latticed window', position);
  window.rotation.y = rotationY;
  box(window, [width + 0.12, height + 0.12, 0.08], m.wood, [0, 0, 0]);
  box(window, [width, height, 0.095], coloredMaterial(0x5c7773, m.cloth), [0, 0, 0.01]);
  box(window, [0.045, height, 0.04], m.wood, [0, 0, 0.065]);
  box(window, [width, 0.045, 0.04], m.wood, [0, 0, 0.065]);
  for (const side of [-1, 1]) box(window, [0.12, height + 0.25, 0.13], m.plank, [side * (width / 2 + 0.11), 0, 0]);
  return window;
}

function addDoor(parent, position, width, height, rotationY = 0) {
  const m = materials(), door = group(parent, 'Plank door', position);
  door.rotation.y = rotationY;
  for (let i = 0; i < 5; i++) box(door, [width / 5 - 0.012, height, 0.095], m.plank, [(i - 2) * width / 5, height / 2, 0]);
  for (const y of [height * 0.28, height * 0.73]) box(door, [width, 0.075, 0.045], m.wood, [0, y, 0.065]);
  for (const side of [-1, 1]) box(door, [0.11, height + 0.15, 0.17], m.wood, [side * (width / 2 + 0.055), height / 2, 0]);
  box(door, [width + 0.24, 0.13, 0.18], m.wood, [0, height + 0.06, 0]);
  sphere(door, 0.035, m.metal, [width * 0.32, height * 0.48, 0.095], [1, 1, 0.55], 8);
  return door;
}

function addFoundation(parent, width, depth, height, m) {
  for (let row = 0; row < 2; row++) for (let i = 0; i < Math.ceil(width / 0.7); i++) {
    const size = Math.min(0.66, width - i * 0.7);
    for (const side of [-1, 1]) box(parent, [size, height, 0.42], m.stone, [-width / 2 + i * 0.7 + size / 2, height / 2, side * depth / 2], [0, (i % 2) * 0.015, 0]);
  }
  for (const side of [-1, 1]) for (let i = 0; i < Math.ceil(depth / 0.7); i++) {
    box(parent, [0.42, height, 0.66], m.stone, [side * width / 2, height / 2, -depth / 2 + 0.35 + i * 0.7]);
  }
}

function addWorkbench(parent, position, rotationY = 0) {
  const m = materials(), bench = group(parent, 'Workbench', position);
  bench.rotation.y = rotationY;
  box(bench, [1.5, 0.14, 0.68], m.plank, [0, 0.88, 0]);
  for (const x of [-0.58, 0.58]) for (const z of [-0.23, 0.23]) box(bench, [0.1, 0.82, 0.1], m.wood, [x, 0.41, z]);
  box(bench, [1.25, 0.08, 0.42], m.wood, [0, 0.25, 0]);
  box(bench, [0.3, 0.22, 0.24], m.wood, [-0.42, 1.04, 0]);
  box(bench, [0.18, 0.05, 0.12], m.metal, [0.35, 0.98, 0.02], [0, 0.3, 0]);
  cylinder(bench, [0.025, 0.025], 0.38, m.wood, [0.48, 1.05, -0.12], [0, 0, -0.5], 6);
  return bench;
}

function addFirepit(parent, position, radius = 0.55) {
  const m = materials(), fire = group(parent, 'Stone fire basin', position);
  for (let i = 0; i < 10; i++) {
    const angle = i / 10 * TAU;
    mesh(fire, new THREE.DodecahedronGeometry(0.16, 0), m.stone, [Math.cos(angle) * radius, 0.13, Math.sin(angle) * radius], [0, angle, 0], [1.2, 0.75, 0.9]);
  }
  for (let i = 0; i < 4; i++) beam(fire, [Math.cos(i * 1.2) * 0.3, 0.16, Math.sin(i * 1.2) * 0.3], [Math.cos(i * 1.2 + 1.8) * 0.3, 0.19, Math.sin(i * 1.2 + 1.8) * 0.3], 0.09, 0.09, m.wood);
  const flame = group(fire, 'Flame', [0, 0.28, 0]);
  for (let i = 0; i < 3; i++) mesh(flame, new THREE.ConeGeometry(0.13 - i * 0.025, 0.52 - i * 0.09, 6), i === 0 ? m.flame : m.ember, [(i - 1) * 0.12, 0.18 + i * 0.035, (i % 2) * 0.06], [0, i, (i - 1) * 0.12]);
  fire.userData.flame = flame;
  const light = new THREE.PointLight(0xffa352, 9, 8, 2);
  light.position.set(0, 1, 0);
  fire.add(light);
  return fire;
}

function timberFrame(parent, width, depth, height, m, doorWidth = 0.9) {
  for (const x of [-width / 2, 0, width / 2]) for (const z of [-depth / 2, depth / 2]) box(parent, [0.14, height, 0.14], m.wood, [x, height / 2, z]);
  for (const y of [0.25, height * 0.53, height - 0.08]) {
    for (const z of [-depth / 2, depth / 2]) box(parent, [width + 0.14, 0.13, 0.14], m.wood, [0, y, z]);
    for (const x of [-width / 2, width / 2]) box(parent, [0.14, 0.13, depth], m.wood, [x, y, 0]);
  }
  for (const side of [-1, 1]) {
    beam(parent, [side * width / 2, height, -depth / 2], [0, height + depth * 0.47, -depth / 2], 0.13, 0.15, m.wood);
    beam(parent, [side * width / 2, height, depth / 2], [0, height + depth * 0.47, depth / 2], 0.13, 0.15, m.wood);
    beam(parent, [side * width / 2, 0.2, -depth / 2], [-side * width / 2, height - 0.15, -depth / 2], 0.09, 0.09, m.wood);
  }
  const gable = new THREE.BufferGeometry();
  const w = width / 2, h = height + depth * 0.47, d = depth / 2;
  gable.setAttribute('position', new THREE.Float32BufferAttribute([
    -w, height, -d, w, height, -d, 0, h, -d,
    w, height, d, -w, height, d, 0, h, d,
  ], 3));
  gable.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1, 0, 0, 1, 0, 0.5, 1], 2));
  gable.computeVertexNormals();
  mesh(parent, gable, m.plank);
  box(parent, [doorWidth + 0.28, 0.15, 0.2], m.wood, [0, 2.02, depth / 2 + 0.02]);
}

export function createShelter(type = 'camp', seed = 1) {
  const root = new THREE.Group(), m = materials(), random = randomFrom(seed);
  root.name = `${type} shelter`;
  if (type === 'camp' || type === 'campfire') {
    const foundation = new THREE.Group();
    for (let i = 0; i < 12; i++) {
      const angle = i / 12 * TAU;
      mesh(foundation, new THREE.DodecahedronGeometry(0.25, 0), m.stone, [Math.cos(angle) * 2.15, 0.12, Math.sin(angle) * 1.7], [0, angle, 0], [1.25, 0.5, 1]);
    }
    root.add(foundation);
    for (const x of [-1.45, 1.45]) for (const z of [-0.85, 0.85]) cylinder(root, [0.075, 0.11], 2.05, m.wood, [x, 1.02, z], [0, 0, x * 0.018], 7);
    beam(root, [-1.55, 1.92, -0.95], [1.55, 1.92, -0.95], 0.12, 0.13, m.wood);
    const canvas = mesh(root, roofGeometry(3.45, 2.45, 0.56), m.cloth, [0, 1.96, 0]);
    canvas.material = coloredMaterial(0xb8aa7e, m.cloth);
    for (const x of [-1.25, 0, 1.25]) beam(root, [x, 2.55, -1.25], [x, 1.95, 1.25], 0.035, 0.035, m.wood);
    box(root, [1.9, 0.12, 0.78], m.plank, [-0.3, 0.47, -0.42]);
    box(root, [1.75, 0.09, 0.66], m.cloth, [-0.3, 0.57, -0.42]);
    box(root, [0.45, 0.13, 0.72], coloredMaterial(0x857457, m.cloth), [-0.88, 0.66, -0.4]);
    addFirepit(root, [0.85, 0, 0.85], 0.48);
    addWorkbench(root, [-1.6, 0, 0.65], 0.25).scale.setScalar(0.68);
    const storage = createCrate();
    storage.position.set(1.75, 0, -0.85); storage.rotation.y = -0.2; storage.scale.setScalar(0.7); root.add(storage);
    root.userData.fire = root.children.find((child) => child.userData.flame)?.userData.flame;
  } else if (type === 'workshop') {
    const width = 4.4, depth = 3.5, height = 2.35;
    addFoundation(root, width, depth, 0.25, m);
    box(root, [width - 0.25, height, 0.16], coloredMaterial(0xa6a58e, m.cloth), [0, height / 2 + 0.25, -depth / 2]);
    for (const side of [-1, 1]) box(root, [0.16, height, depth], coloredMaterial(0xa6a58e, m.cloth), [side * width / 2, height / 2 + 0.25, 0]);
    for (const side of [-1, 1]) box(root, [(width - 1.1) / 2, height, 0.16], m.plank, [side * (width + 1.1) / 4, height / 2 + 0.25, depth / 2]);
    box(root, [1.05, 0.5, 0.16], m.plank, [0, height + 0.01, depth / 2]);
    timberFrame(root, width, depth, height + 0.25, m);
    addRoof(root, width, depth, height + 0.25, 1.05, m);
    addDoor(root, [0, 0.25, depth / 2 + 0.02], 0.95, 1.85);
    addWindow(root, [-1.45, 1.5, depth / 2 + 0.09], 0.7, 0.65);
    addWindow(root, [width / 2 + 0.1, 1.5, -0.55], 0.7, 0.65, Math.PI / 2);
    addWorkbench(root, [-0.85, 0.25, -0.7], 0);
    box(root, [0.95, 0.62, 0.72], coloredMaterial(0x777568, m.stone), [1.25, 0.56, -0.95]);
    box(root, [0.58, 0.12, 0.45], m.ember, [1.25, 0.93, -0.95]);
    cylinder(root, [0.19, 0.24], 2.3, m.stone, [1.5, 1.65, -1.42], null, 7);
    const chimney = cylinder(root, [0.26, 0.26], 0.18, m.stone, [1.5, 2.86, -1.42], null, 7);
    chimney.rotation.y = random() * 0.2;
    const crate = createCrate(); crate.position.set(1.7, 0.25, 1.05); root.add(crate);
  } else {
    const width = 4.7, depth = 4, height = 2.5;
    addFoundation(root, width, depth, 0.3, m);
    for (let i = 0; i < 11; i++) {
      const y = 0.42 + i * 0.205;
      for (const z of [-depth / 2, depth / 2]) box(root, [width, 0.19, 0.13], m.plank, [0, y, z]);
      for (const x of [-width / 2, width / 2]) box(root, [0.13, 0.19, depth], m.plank, [x, y, 0]);
    }
    timberFrame(root, width, depth, height + 0.3, m, 1.05);
    addRoof(root, width, depth, height + 0.3, 1.25, m);
    addDoor(root, [0, 0.3, depth / 2 + 0.04], 1.02, 1.92);
    addWindow(root, [-1.48, 1.65, depth / 2 + 0.09], 0.72, 0.72);
    addWindow(root, [1.48, 1.65, depth / 2 + 0.09], 0.72, 0.72);
    addWindow(root, [width / 2 + 0.09, 1.65, -0.8], 0.72, 0.72, Math.PI / 2);
    box(root, [1.35, 0.38, 2.1], m.wood, [-1.15, 0.65, -0.8]);
    box(root, [1.3, 0.18, 1.95], m.cloth, [-1.15, 0.91, -0.8]);
    box(root, [1.18, 0.12, 0.45], coloredMaterial(0x857457, m.cloth), [-1.15, 1.04, -1.42]);
    addFirepit(root, [1.15, 0.3, -0.85], 0.4).scale.setScalar(0.8);
    box(root, [0.8, 0.08, 0.65], m.plank, [1.2, 0.83, 1.15]);
    for (const x of [0.9, 1.5]) box(root, [0.08, 0.5, 0.08], m.wood, [x, 0.56, 1.15]);
    const crate = createCrate(); crate.position.set(-1.75, 0.3, 1.25); root.add(crate);
  }
  root.userData.type = type;
  return root;
}

export function createCrate() {
  const root = new THREE.Group(), m = materials();
  root.name = 'Iron-banded supply crate';
  for (const z of [-0.32, 0.32]) for (let i = 0; i < 4; i++) box(root, [0.82, 0.18, 0.075], m.plank, [0, 0.1 + i * 0.19, z]);
  for (const x of [-0.39, 0.39]) for (let i = 0; i < 4; i++) box(root, [0.075, 0.18, 0.68], m.plank, [x, 0.1 + i * 0.19, 0]);
  for (const x of [-0.3, 0.3]) {
    box(root, [0.065, 0.79, 0.035], m.metal, [x, 0.4, 0.372]);
    box(root, [0.065, 0.79, 0.035], m.metal, [x, 0.4, -0.372]);
  }
  for (const y of [0.13, 0.68]) box(root, [0.85, 0.055, 0.035], m.metal, [0, y, 0.372]);
  beam(root, [-0.38, 0.12, 0.4], [0.38, 0.68, 0.4], 0.065, 0.035, m.wood);
  box(root, [0.18, 0.12, 0.035], m.leather, [0, 0.43, 0.405]);
  for (const x of [-0.3, 0.3]) for (const y of [0.13, 0.68]) sphere(root, 0.014, m.metal, [x, y, 0.397], [1, 1, 0.45], 6);
  return root;
}

export function createTorch() {
  const root = new THREE.Group(), m = materials();
  root.name = 'Pitch torch';
  cylinder(root, [0.035, 0.045], 0.95, m.wood, [0, 0.47, 0], null, 7);
  cylinder(root, [0.075, 0.065], 0.2, m.leather, [0, 0.87, 0], null, 8);
  for (let i = 0; i < 4; i++) cylinder(root, [0.079, 0.079], 0.025, m.cloth, [0, 0.79 + i * 0.048, 0], null, 8);
  const flame = group(root, 'Flame', [0, 1.05, 0]);
  mesh(flame, new THREE.ConeGeometry(0.12, 0.38, 7), m.ember, [0, 0.1, 0]);
  mesh(flame, new THREE.ConeGeometry(0.07, 0.29, 6), m.flame, [0.015, 0.12, 0.015], [0, 0, -0.12]);
  const light = new THREE.PointLight(0xffa552, 7, 7, 2);
  light.position.y = 1.18;
  root.add(light);
  root.userData.flame = flame;
  return root;
}

export function createResource(type = 'tree', seed = 1) {
  if (type === 'tree') return createTree('pine', seed);
  if (type === 'rock') return createRock(seed);
  const root = new THREE.Group(), m = materials(), random = randomFrom(seed);
  root.name = type === 'berry' ? 'Wild berry thicket' : 'Fiber herb bundle';
  if (type === 'berry') {
    const stems = [], leaves = [], berries = [];
    for (let i = 0; i < 7; i++) {
      const angle = random() * TAU, radius = random() * 0.35, height = 0.45 + random() * 0.45;
      const base = [Math.cos(angle) * radius, 0, Math.sin(angle) * radius];
      stems.push(branchGeometry(base, [base[0] * 1.4, height, base[2] * 1.4], 0.012));
      for (let j = 0; j < 3; j++) {
        const y = height * (0.45 + j * 0.23), side = j % 2 ? 1 : -1;
        leaves.push({ geometry: new THREE.IcosahedronGeometry(0.11, 0), position: [base[0] + side * 0.11, y, base[2]], scale: [1.45, 0.35, 0.8], rotation: [0, angle, side * 0.35], low: 0x4c7041, high: 0x819054, seed: seed + i * 11 + j });
        berries.push({ position: [base[0] + side * 0.1, y - 0.055, base[2] + 0.055], radius: 0.035 + random() * 0.012 });
      }
    }
    mesh(root, mergeColored(stems.map((geometry, i) => ({ geometry, low: 0x53613b, high: 0x778153, seed: seed + i }))), m.leafDark);
    mesh(root, mergeColored(leaves), m.leaf);
    const berryMaterial = coloredMaterial(0x8e3e3d, m.leafDark);
    berries.forEach(({ position, radius }) => sphere(root, radius, berryMaterial, position, [1, 1, 1], 7));
  } else {
    const blades = [];
    for (let i = 0; i < 22; i++) {
      const angle = random() * TAU, radius = random() * 0.26, height = 0.35 + random() * 0.55, width = 0.025 + random() * 0.025;
      const positions = [
        -width, 0, 0, width, 0, 0, Math.cos(angle) * 0.12, height, Math.sin(angle) * 0.12,
        -width, 0, 0, Math.cos(angle) * 0.12, height, Math.sin(angle) * 0.12, Math.cos(angle + 1.57) * 0.08, height * 0.48, Math.sin(angle + 1.57) * 0.08,
      ];
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.translate(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      blades.push({ geometry, low: 0x778452, high: 0xb1a972, seed: seed + i });
    }
    mesh(root, mergeColored(blades), m.leaf);
    cylinder(root, [0.055, 0.08], 0.07, m.leather, [0, 0.2, 0], null, 8);
  }
  root.userData.resourceType = type;
  return root;
}

export function disposeObject(root) {
  if (!root) return;
  const geometries = new Set(), materialSet = new Set(), textures = new Set(), lights = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    const list = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
    for (const material of list) {
      if (materialSet.has(material)) continue;
      materialSet.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
    if (object.isLight) lights.add(object);
    if (object.isInstancedMesh) object.dispose();
  });
  geometries.forEach((geometry) => geometry.dispose());
  textures.forEach((texture) => texture.dispose());
  materialSet.forEach((material) => material.dispose());
  lights.forEach((light) => light.shadow?.map?.dispose());
  root.removeFromParent();
}
