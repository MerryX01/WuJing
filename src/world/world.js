import * as THREE from 'three';
import { createMaterials, createTree, createRock, createResource, createShelter, createNPC, createCrate, createTorch, disposeObject } from '../assets/procedural.js';
import { compactStaticGroup, compactCharacter } from '../assets/optimize.js';

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

function seeded(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export function riverCenter(z) {
  return -24 + Math.sin(z * 0.045) * 5 + Math.sin(z * 0.12) * 1.8;
}

export function heightAt(x, z) {
  const riverDistance = Math.abs(x - riverCenter(z));
  if (riverDistance < 5.2) return -0.55 - (5.2 - riverDistance) * 0.04;
  const distanceToCamp = Math.hypot(x, z);
  const flatten = clamp((distanceToCamp - 11) / 16, 0, 1);
  const hills = Math.sin(x * 0.075) * 1.8 + Math.cos(z * 0.065) * 1.4 + Math.sin((x + z) * 0.11) * 0.55 + Math.cos((x - z) * 0.035) * 1.25;
  const ridge = Math.max(0, Math.hypot(x - 63, z - 48) - 28) * 0.13;
  const coast = z > 58 ? -Math.max(0, z - 58) * 0.08 : 0;
  return lerp(0.4, hills + ridge + coast, flatten);
}

export class World {
  constructor(scene, renderer, quality = 'high') {
    this.scene = scene;
    this.renderer = renderer;
    this.quality = quality;
    this.random = seeded(20261126);
    this.resourceNodes = [];
    this.interactables = [];
    this.buildings = [];
    this.workers = [];
    this.enemies = [];
    this.markers = [];
    this.discovered = new Set(['河湾营地']);
    this.animations = [];
    this.clouds = [];
    this.time = 0;
    this.group = new THREE.Group();
    this.group.name = 'Bay Frontier';
    scene.add(this.group);
    this.materials = createMaterials(renderer);
    this.setupAtmosphere();
    this.buildTerrain();
    this.buildWater();
    this.buildLighting();
    this.buildVegetation();
    this.buildCamp();
    this.buildStarterResources();
    this.buildLandmarks();
    this.buildWeather();
    this.setQuality(quality);
  }

  setupAtmosphere() {
    this.scene.background = new THREE.Color(0x91a7a0);
    this.scene.fog = new THREE.FogExp2(0x91a7a0, 0.0075);
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x597c7f) },
        bottomColor: { value: new THREE.Color(0xd8d4b9) },
        offset: { value: 20 },
        exponent: { value: 0.7 },
        sunDirection: { value: new THREE.Vector3(-0.4, 0.7, -0.3) },
      },
      vertexShader: `varying vec3 vWorldPosition; void main(){ vec4 worldPosition=modelMatrix*vec4(position,1.0); vWorldPosition=worldPosition.xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 topColor; uniform vec3 bottomColor; uniform float offset; uniform float exponent; uniform vec3 sunDirection; varying vec3 vWorldPosition; void main(){ float h=normalize(vWorldPosition+vec3(0.0,offset,0.0)).y; float t=pow(max(h,0.0),exponent); vec3 color=mix(bottomColor,topColor,t); float sun=pow(max(dot(normalize(vWorldPosition),normalize(sunDirection)),0.0),350.0); color+=vec3(1.0,.76,.42)*sun*.9; gl_FragColor=vec4(color,1.0); }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 18), this.skyMaterial);
    this.scene.add(this.sky);

    const cloudTexture = this.makeCloudTexture();
    for (let i = 0; i < 20; i++) {
      const material = new THREE.SpriteMaterial({ map: cloudTexture, transparent: true, opacity: 0.2, depthWrite: false, color: 0xd8dfd4 });
      const cloud = new THREE.Sprite(material);
      cloud.position.set((this.random() - 0.5) * 420, 58 + this.random() * 45, (this.random() - 0.5) * 420);
      const size = 38 + this.random() * 55;
      cloud.scale.set(size * 2.1, size, 1);
      cloud.userData.speed = 0.25 + this.random() * 0.35;
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }

    const distantMaterial = new THREE.MeshStandardMaterial({ color: 0x526c61, roughness: 1, flatShading: true });
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2;
      const radius = 155 + this.random() * 65;
      const mountain = new THREE.Mesh(new THREE.ConeGeometry(22 + this.random() * 25, 24 + this.random() * 45, 7, 2), distantMaterial);
      mountain.position.set(Math.cos(angle) * radius, 2 + this.random() * 8, Math.sin(angle) * radius);
      mountain.rotation.y = this.random() * Math.PI;
      mountain.scale.z = 0.7 + this.random() * 1.8;
      mountain.receiveShadow = true;
      this.group.add(mountain);
    }
  }

  makeCloudTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(64, 64, 5, 64, 64, 60);
    gradient.addColorStop(0, 'rgba(255,255,255,.8)');
    gradient.addColorStop(0.45, 'rgba(255,255,255,.45)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }

  buildTerrain() {
    const geometry = new THREE.PlaneGeometry(220, 220, this.quality === 'high' ? 100 : 72, this.quality === 'high' ? 100 : 72);
    geometry.rotateX(-Math.PI / 2);
    const position = geometry.attributes.position;
    const colors = [];
    const color = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      const y = heightAt(x, z);
      position.setY(i, y);
      const riverDistance = Math.abs(x - riverCenter(z));
      const noise = Math.sin(x * 1.3 + z * 0.7) * Math.cos(z * 1.1) * 0.05;
      if (riverDistance < 6.3) color.setRGB(0.42 + noise, 0.39 + noise, 0.28 + noise);
      else if (y > 5.5) color.setRGB(0.43 + noise, 0.48 + noise, 0.42 + noise);
      else color.setRGB(0.34 + noise, 0.43 + noise, 0.29 + noise);
      colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ color: 0xe0e3cf, map: this.materials.ground.map, vertexColors: true, roughness: 1, metalness: 0 });
    material.map.wrapS = material.map.wrapT = THREE.RepeatWrapping;
    material.map.repeat.set(28, 28);
    this.terrain = new THREE.Mesh(geometry, material);
    this.terrain.receiveShadow = true;
    this.terrain.name = 'Procedural frontier terrain';
    this.group.add(this.terrain);

    const pathMaterial = new THREE.MeshStandardMaterial({ color: 0x7d7258, roughness: 1, transparent: true, opacity: 0.65, depthWrite: false });
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(3, heightAt(3, 8) + 0.035, 8), new THREE.Vector3(1, heightAt(1, 1) + 0.035, 1),
      new THREE.Vector3(-8, heightAt(-8, -5) + 0.035, -5), new THREE.Vector3(-16, heightAt(-16, -13) + 0.035, -13),
      new THREE.Vector3(-20, heightAt(-20, -25) + 0.035, -25),
    ]);
    const path = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.85, 5, false), pathMaterial);
    path.scale.y = 0.05;
    this.group.add(path);
  }

  buildWater() {
    this.waterMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 }, color: { value: new THREE.Color(0x3e7374) }, skyColor: { value: new THREE.Color(0x9bb2aa) } },
      vertexShader: `uniform float time; varying vec3 vWorld; varying float vWave; void main(){ vec3 p=position; float wave=sin(p.x*.55+time*.8)*.08+cos(p.z*.8-time*.5)*.06; p.y+=wave; vWave=wave; vec4 world=modelMatrix*vec4(p,1.0); vWorld=world.xyz; gl_Position=projectionMatrix*viewMatrix*world; }`,
      fragmentShader: `uniform float time; uniform vec3 color; uniform vec3 skyColor; varying vec3 vWorld; varying float vWave; void main(){ float ripple=sin(vWorld.x*1.7+vWorld.z*.8+time)*.5+.5; float shine=pow(ripple,18.0)*.16; vec3 c=mix(color,skyColor,.35+vWave*1.4)+shine; gl_FragColor=vec4(c,.82); }`,
    });
    const geometry = new THREE.PlaneGeometry(12, 220, 12, 100);
    geometry.rotateX(-Math.PI / 2);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      pos.setX(i, pos.getX(i) + riverCenter(z));
      pos.setY(i, 0.22);
    }
    geometry.computeVertexNormals();
    this.water = new THREE.Mesh(geometry, this.waterMaterial);
    this.water.renderOrder = 1;
    this.group.add(this.water);
  }

  buildLighting() {
    this.hemisphere = new THREE.HemisphereLight(0xc8d9d2, 0x344332, 2.1);
    this.scene.add(this.hemisphere);
    this.sun = new THREE.DirectionalLight(0xffe4b1, 3.2);
    this.sun.position.set(-45, 75, -35);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.quality === 'high' ? 1024 : 512, this.quality === 'high' ? 1024 : 512);
    this.sun.shadow.camera.left = -50;
    this.sun.shadow.camera.right = 50;
    this.sun.shadow.camera.top = 50;
    this.sun.shadow.camera.bottom = -50;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 180;
    this.sun.shadow.bias = -0.00035;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.moon = new THREE.DirectionalLight(0x91b5c8, 0.2);
    this.moon.position.set(40, 50, 20);
    this.scene.add(this.moon);
  }

  buildVegetation() {
    const treeCount = 65;
    for (let i = 0; i < treeCount; i++) {
      const x = (this.random() - 0.5) * 190;
      const z = (this.random() - 0.5) * 190;
      if (Math.hypot(x, z) < 15 || Math.abs(x - riverCenter(z)) < 9 || z > 62 || Math.hypot(x - 55, z - 44) < 13) continue;
      const kind = this.random() > 0.24 ? 'pine' : 'broadleaf';
      const tree = kind === 'pine' ? createTree(kind, i + 4) : createTree(kind, i + 4);
      tree.position.set(x, heightAt(x, z), z);
      tree.rotation.y = this.random() * Math.PI * 2;
      const scale = 0.75 + this.random() * 0.65;
      tree.scale.setScalar(scale);
      compactStaticGroup(tree);
      tree.userData.sway = tree;
      tree.traverse((object) => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
      this.group.add(tree);
      this.animations.push({ object: tree.userData.sway || tree, phase: this.random() * Math.PI * 2, strength: 0.012 });
      this.resourceNodes.push({ type: 'wood', group: tree, x, z, active: true, amount: 3, respawn: 0, radius: 1.1 * scale, baseScale: scale });
    }

    for (let i = 0; i < 38; i++) {
      const x = (this.random() - 0.5) * 185;
      const z = (this.random() - 0.5) * 185;
      if (Math.hypot(x, z) < 13 || Math.abs(x - riverCenter(z)) < 7 || z > 64) continue;
      const rock = createRock(i + 90);
      rock.position.set(x, heightAt(x, z), z);
      rock.rotation.y = this.random() * Math.PI * 2;
      const scale = 0.6 + this.random() * 1.2;
      rock.scale.setScalar(scale);
      compactStaticGroup(rock);
      rock.traverse((object) => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
      this.group.add(rock);
      this.resourceNodes.push({ type: 'stone', group: rock, x, z, active: true, amount: 2, respawn: 0, radius: scale, baseScale: scale });
    }

    for (let i = 0; i < 48; i++) {
      const x = (this.random() - 0.5) * 150;
      const z = (this.random() - 0.5) * 150;
      if (Math.hypot(x, z) < 9 || Math.abs(x - riverCenter(z)) < 6) continue;
      const type = i % 3 === 0 ? 'berry' : 'fiber';
      const resource = createResource(type, i + 300);
      resource.position.set(x, heightAt(x, z), z);
      resource.rotation.y = this.random() * Math.PI * 2;
      compactStaticGroup(resource);
      this.group.add(resource);
      this.resourceNodes.push({ type, group: resource, x, z, active: true, amount: 2, respawn: 0, radius: 0.65 });
    }

    const grassGeometry = new THREE.BufferGeometry();
    grassGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
      -0.11, 0, 0, 0.11, 0, 0, 0.02, 0.62, 0.03,
      0, 0, -0.1, 0, 0, 0.1, 0.03, 0.48, 0,
    ], 3));
    grassGeometry.computeVertexNormals();
    const grassMaterial = new THREE.MeshStandardMaterial({ color: 0x6f8352, roughness: 1, side: THREE.DoubleSide, vertexColors: false });
    const grassCount = this.quality === 'high' ? 2400 : 1000;
    this.grass = new THREE.InstancedMesh(grassGeometry, grassMaterial, grassCount);
    const dummy = new THREE.Object3D();
    const grassColor = new THREE.Color();
    let index = 0;
    for (let i = 0; i < grassCount * 3 && index < grassCount; i++) {
      const x = (this.random() - 0.5) * 170;
      const z = (this.random() - 0.5) * 170;
      if (Math.abs(x - riverCenter(z)) < 6.4 || Math.hypot(x, z) < 4) continue;
      dummy.position.set(x, heightAt(x, z), z);
      dummy.rotation.y = this.random() * Math.PI;
      const scale = 0.5 + this.random() * 0.9;
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      this.grass.setMatrixAt(index, dummy.matrix);
      grassColor.setHSL(0.2 + this.random() * 0.06, 0.2 + this.random() * 0.12, 0.28 + this.random() * 0.12);
      this.grass.setColorAt(index, grassColor);
      index++;
    }
    this.grass.count = index;
    this.grass.receiveShadow = true;
    this.grass.instanceMatrix.needsUpdate = true;
    this.group.add(this.grass);
  }

  buildCamp() {
    const camp = createShelter('camp', 3);
    camp.position.set(-7, heightAt(-7, -7), -7);
    camp.rotation.y = 0.35;
    compactStaticGroup(camp);
    this.group.add(camp);
    this.markers.push({ x: -7, z: -7, name: '旧营地', color: '#c4a873', important: true });

    const stall = new THREE.Group();
    const postMaterial = this.materials.wood;
    for (const x of [-1.7, 1.7]) for (const z of [-1.1, 1.1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.7, 7), postMaterial);
      post.position.set(x, 1.35, z);
      post.castShadow = true;
      stall.add(post);
    }
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3), new THREE.MeshStandardMaterial({ color: 0x8a7652, roughness: 1, side: THREE.DoubleSide }));
    roof.rotation.x = -Math.PI / 2 + 0.12;
    roof.position.y = 2.75;
    roof.castShadow = true;
    stall.add(roof);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.18, 1.05), this.materials.plank);
    counter.position.y = 1.05;
    counter.castShadow = counter.receiveShadow = true;
    stall.add(counter);
    for (let i = 0; i < 3; i++) {
      const crate = createCrate();
      crate.scale.setScalar(0.55);
      crate.position.set(-1 + i * 0.9, 1.38, 0);
      stall.add(crate);
    }
    stall.position.set(-11, heightAt(-11, -4), -4);
    stall.rotation.y = 0.15;
    compactStaticGroup(stall);
    this.group.add(stall);
    this.marketPosition = new THREE.Vector3(-11, heightAt(-11, -4), -4);
    this.interactables.push({ type: 'market', group: stall, x: -11, z: -4, radius: 3.3, name: '河湾市场', detail: '出售资源 · 招募伙伴' });
    this.markers.push({ x: -11, z: -4, color: '#e1bb70', important: true });

    const merchant = createNPC('trader');
    compactCharacter(merchant);
    merchant.group.position.set(-9.3, heightAt(-9.3, -3.3), -3.3);
    merchant.group.rotation.y = -1;
    this.group.add(merchant.group);
    this.merchant = merchant;

    const well = new THREE.Group();
    const stoneRing = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.28, 8, 18), this.materials.stone);
    stoneRing.rotation.x = Math.PI / 2;
    stoneRing.position.y = 0.4;
    stoneRing.castShadow = stoneRing.receiveShadow = true;
    well.add(stoneRing);
    for (const x of [-1.15, 1.15]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.7, 7), this.materials.wood);
      post.position.set(x, 1.35, 0);
      post.castShadow = true;
      well.add(post);
    }
    const wellRoof = new THREE.Mesh(new THREE.ConeGeometry(1.9, 0.8, 4), this.materials.roof);
    wellRoof.rotation.y = Math.PI / 4;
    wellRoof.position.y = 2.8;
    wellRoof.castShadow = true;
    well.add(wellRoof);
    well.position.set(-14, heightAt(-14, 4), 4);
    compactStaticGroup(well);
    this.group.add(well);
    this.interactables.push({ type: 'well', group: well, x: -14, z: 4, radius: 2.3, name: '取水', detail: '装满水袋并恢复口渴' });

    const sign = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.5, 0.12), this.materials.wood);
    board.position.y = 1.8;
    sign.add(board);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2, 6), this.materials.wood);
    post.position.y = 0.9;
    sign.add(post);
    sign.position.set(1.8, heightAt(1.8, 3), 3);
    sign.rotation.y = -0.6;
    this.group.add(sign);
  }

  buildStarterResources() {
    const woodPoints = [[-2, 12], [5, 13], [10, 9], [13, 13], [-4, 17], [8, 18]];
    woodPoints.forEach(([x, z], index) => {
      const group = new THREE.Group();
      for (let branch = 0; branch < 3; branch++) {
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, 0.9 + branch * 0.18, 6), this.materials.bark);
        stick.rotation.z = Math.PI / 2;
        stick.rotation.y = branch * 1.1 + index;
        stick.position.set((branch - 1) * 0.12, 0.09 + branch * 0.035, branch * 0.09);
        stick.castShadow = true;
        group.add(stick);
      }
      group.position.set(x, heightAt(x, z), z);
      this.group.add(group);
      this.resourceNodes.push({ type: 'wood', group, x, z, active: true, amount: 1, respawn: 0, radius: 0.55, handOnly: true, baseScale: 1 });
    });
    const stonePoints = [[12, 4], [15, 8], [10, -4], [16, -6], [-5, 12], [-8, 16]];
    stonePoints.forEach(([x, z], index) => {
      const group = new THREE.Group();
      for (let rock = 0; rock < 3; rock++) {
        const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + rock * 0.04, 0), this.materials.stone);
        pebble.scale.y = 0.55;
        pebble.position.set((rock - 1) * 0.2, 0.12, Math.sin(rock + index) * 0.12);
        pebble.rotation.set(rock, index, rock * 0.5);
        pebble.castShadow = pebble.receiveShadow = true;
        group.add(pebble);
      }
      group.position.set(x, heightAt(x, z), z);
      this.group.add(group);
      this.resourceNodes.push({ type: 'stone', group, x, z, active: true, amount: 1, respawn: 0, radius: 0.5, handOnly: true, baseScale: 1 });
    });
  }

  buildLandmarks() {
    const ruins = new THREE.Group();
    const stone = this.materials.stone;
    for (const x of [-2.4, 2.4]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 4.8, 0.8), stone);
      pillar.position.set(x, 2.4, 0);
      pillar.rotation.z = x > 0 ? 0.07 : -0.04;
      pillar.castShadow = pillar.receiveShadow = true;
      ruins.add(pillar);
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.35, 1.3), stone);
      base.position.set(x, 0.18, 0);
      base.castShadow = base.receiveShadow = true;
      ruins.add(base);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.65, 0.85), stone);
    lintel.position.y = 4.75;
    lintel.rotation.z = -0.05;
    lintel.castShadow = true;
    ruins.add(lintel);
    for (let i = 0; i < 7; i++) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.7 + this.random(), 0.5, 0.7), stone);
      block.position.set((this.random() - 0.5) * 8, 0.3, (this.random() - 0.5) * 6);
      block.rotation.set(this.random(), this.random(), this.random());
      block.castShadow = block.receiveShadow = true;
      ruins.add(block);
    }
    ruins.position.set(57, heightAt(57, 44), 44);
    ruins.rotation.y = -0.4;
    compactStaticGroup(ruins);
    this.group.add(ruins);
    this.interactables.push({ type: 'ruin', group: ruins, x: 57, z: 44, radius: 5, name: '无名门廊', detail: '发现地点 · 获得 12 铜币' });
    this.markers.push({ x: 57, z: 44, color: '#a2b9af', important: true });

    for (let i = 0; i < 18; i++) {
      const angle = this.random() * Math.PI * 2;
      const radius = 16 + this.random() * 55;
      const x = 57 + Math.cos(angle) * radius;
      const z = 44 + Math.sin(angle) * radius;
      const stone = createRock(i + 800);
      stone.position.set(x, heightAt(x, z), z);
      stone.scale.setScalar(1.2 + this.random() * 1.8);
      this.group.add(stone);
    }
  }

  buildWeather() {
    const count = this.quality === 'high' ? 950 : 400;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const x = (this.random() - 0.5) * 90;
      const y = this.random() * 35;
      const z = (this.random() - 0.5) * 90;
      positions.set([x, y, z, x - 0.08, y - 0.7, z + 0.03], i * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({ color: 0xbaccc7, transparent: true, opacity: 0, depthWrite: false });
    this.rain = new THREE.LineSegments(geometry, material);
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  addBuilding(type, position) {
    position.y = heightAt(position.x, position.z);
    const group = createShelter(type, Math.floor(this.time * 1000) + this.buildings.length);
    group.position.copy(position);
    const rotation = type === 'house' ? Math.PI / 4 : this.random() * Math.PI;
    group.rotation.y = rotation;
    compactStaticGroup(group);
    this.group.add(group);
    const radius = { campfire: 1.8, workshop: 2.8, house: 3.4 }[type];
    const building = { type, group, x: position.x, z: position.z, radius };
    this.buildings.push(building);
    if (type === 'campfire' || type === 'house') {
      const light = new THREE.PointLight(0xffa958, type === 'campfire' ? 16 : 9, type === 'campfire' ? 14 : 11, 2);
      light.position.copy(position).add(new THREE.Vector3(0, type === 'campfire' ? 1.1 : 2.1, 0));
      this.group.add(light);
      building.light = light;
    }
    this.markers.push({ x: position.x, z: position.z, color: '#e7bc72', important: true });
    return building;
  }

  addWorker(worker) {
    const npc = createNPC(worker.job === 'trader' ? 'trader' : 'worker');
    compactCharacter(npc);
    const angle = this.workers.length * 2.1 + 0.8;
    const position = new THREE.Vector3(Math.cos(angle) * 4.5, 0, Math.sin(angle) * 4.5);
    position.y = heightAt(position.x, position.z);
    npc.group.position.copy(position);
    npc.group.scale.setScalar(0.94);
    this.group.add(npc.group);
    const entry = { data: worker, ...npc, target: position.clone(), phase: this.random() * Math.PI * 2 };
    this.workers.push(entry);
    return entry;
  }

  setWorkerJob(workerId, job) {
    const worker = this.workers.find((entry) => entry.data.id === workerId);
    if (worker) worker.data.job = job;
  }

  setQuality(quality) {
    this.quality = quality;
    const high = quality === 'high';
    this.renderer.shadowMap.enabled = high;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, high ? 1.25 : 0.8));
    this.sun.shadow.mapSize.set(high ? 1024 : 512, high ? 1024 : 512);
    this.grass.count = high ? Math.min(this.grass.instanceMatrix.count, 2400) : Math.min(this.grass.instanceMatrix.count, 900);
    this.rain.geometry.setDrawRange(0, high ? 1900 : 800);
  }

  validPlacement(type, position, playerPosition) {
    const radius = { campfire: 1.8, workshop: 2.8, house: 3.4 }[type];
    if (position.distanceTo(playerPosition) > 16) return '距离太远';
    if (position.distanceTo(this.marketPosition) < 6) return '市场附近不能建造';
    if (Math.abs(position.x - riverCenter(position.z)) < 8) return '不能在水面建造';
    if (heightAt(position.x, position.z) > 5.2) return '坡度过大';
    if (this.buildings.some((building) => Math.hypot(building.x - position.x, building.z - position.z) < building.radius + radius + 0.8)) return '与现有建筑重叠';
    if (this.resourceNodes.some((node) => node.active && Math.hypot(node.x - position.x, node.z - position.z) < node.radius + radius * 0.7)) return '这里有可采集资源';
    return null;
  }

  nearestResource(position, maxDistance = 3.1) {
    let nearest = null;
    let distance = maxDistance;
    for (const node of this.resourceNodes) {
      if (!node.active) continue;
      const current = Math.hypot(position.x - node.x, position.z - node.z) - node.radius;
      if (current < distance) {
        distance = current;
        nearest = node;
      }
    }
    return nearest;
  }

  nearestInteractable(position, maxDistance = 3.4) {
    let nearest = null;
    let distance = maxDistance;
    for (const item of this.interactables) {
      const current = Math.hypot(position.x - item.x, position.z - item.z);
      if (current < distance) {
        distance = current;
        nearest = item;
      }
    }
    return nearest;
  }

  harvest(node) {
    if (!node.active) return;
    node.active = false;
    node.amount -= 1;
    node.group.visible = false;
    node.respawn = node.amount > 0 ? 90 : 300;
  }

  discover(position) {
    const zones = [
      { name: '低语松林', x: 34, z: 6, radius: 38 },
      { name: '灰岩坡', x: 54, z: 42, radius: 32 },
      { name: '月溪', x: -22, z: -16, radius: 28 },
      { name: '无名门廊', x: 57, z: 44, radius: 15 },
    ];
    for (const zone of zones) {
      if (Math.hypot(position.x - zone.x, position.z - zone.z) < zone.radius && !this.discovered.has(zone.name)) {
        this.discovered.add(zone.name);
        return zone.name;
      }
    }
    return null;
  }

  update(dt, state, playerPosition) {
    this.time += dt;
    this.waterMaterial.uniforms.time.value = this.time;
    const hour = state.clock / 60;
    const daylight = clamp(Math.sin(((hour - 5.5) / 14) * Math.PI), 0, 1);
    const dusk = clamp(1 - Math.abs(hour - 18) / 3, 0, 1);
    this.sun.intensity = 0.18 + daylight * 3.8;
    this.sun.color.set(daylight < 0.35 ? 0xffc080 : 0xffe4b1);
    const angle = ((hour - 6) / 12) * Math.PI;
    this.sun.position.set(Math.cos(angle) * 65, Math.max(7, Math.sin(angle) * 80), -35);
    this.sun.target.position.copy(playerPosition);
    this.sun.target.updateMatrixWorld();
    this.hemisphere.intensity = 0.5 + daylight * 2.15;
    this.moon.intensity = (1 - daylight) * 0.65;
    const rain = state.weather === 'rain' ? state.weatherBlend : 0;
    const dayTop = new THREE.Color(0x597c7f);
    const nightTop = new THREE.Color(0x101e2c);
    const dayBottom = new THREE.Color(dusk > 0.2 ? 0xc69b76 : 0xd8d4b9);
    const nightBottom = new THREE.Color(0x263a42);
    const top = nightTop.clone().lerp(dayTop, daylight).lerp(new THREE.Color(0x52686b), rain * 0.55);
    const bottom = nightBottom.clone().lerp(dayBottom, daylight).lerp(new THREE.Color(0x7f928b), rain * 0.55);
    this.skyMaterial.uniforms.topColor.value.copy(top);
    this.skyMaterial.uniforms.bottomColor.value.copy(bottom);
    this.skyMaterial.uniforms.sunDirection.value.copy(this.sun.position).normalize();
    this.scene.fog.color.copy(bottom).lerp(top, 0.25);
    this.scene.fog.density = 0.006 + rain * 0.011 + (1 - daylight) * 0.003;
    this.rain.material.opacity = rain * 0.42;
    this.rain.visible = rain > 0.02;
    if (this.rain.visible) {
      this.rain.position.set(playerPosition.x, 0, playerPosition.z);
      const positions = this.rain.geometry.attributes.position;
      for (let i = 0; i < positions.count; i += 2) {
        let y = positions.getY(i) - dt * 22;
        let x = positions.getX(i) - dt * 2;
        if (y < 0) { y = 28 + this.random() * 12; x = (this.random() - 0.5) * 90; }
        positions.setXY(i, x, y);
        positions.setXY(i + 1, x - 0.08, y - 0.7);
      }
      positions.needsUpdate = true;
    }
    for (const cloud of this.clouds) {
      cloud.position.x += dt * cloud.userData.speed;
      if (cloud.position.x > 230) cloud.position.x = -230;
      cloud.material.opacity = 0.12 + rain * 0.28 + (1 - daylight) * 0.04;
    }
    for (const animation of this.animations) {
      animation.object.rotation.z = Math.sin(this.time * 0.7 + animation.phase) * animation.strength;
      animation.object.rotation.x = Math.cos(this.time * 0.5 + animation.phase) * animation.strength * 0.5;
    }
    for (const node of this.resourceNodes) {
      if (!node.active && node.respawn > 0) {
        node.respawn -= dt;
        if (node.respawn <= 0) {
          node.active = true;
          node.amount = node.type === 'wood' ? 3 : 2;
          node.group.visible = true;
          node.group.scale.multiplyScalar(0.01);
          node.group.userData.grow = 1;
        }
      }
      if (node.group.userData.grow) {
        node.group.scale.multiplyScalar(1 + dt * 3);
        if (node.group.scale.x > (node.baseScale || 0.99)) {
          node.group.scale.setScalar(node.baseScale || 1);
          delete node.group.userData.grow;
        }
      }
    }
    for (const worker of this.workers) {
      const job = worker.data.job;
      worker.phase += dt;
      let destination = worker.group.position;
      if (job === 'woodcutter') {
        const trees = this.resourceNodes.filter((node) => node.type === 'wood' && node.active);
        if (trees.length) destination = trees[Math.floor(this.time / 14 + worker.phase) % trees.length].group.position;
      } else if (job === 'gatherer') {
        const plants = this.resourceNodes.filter((node) => node.type === 'fiber' && node.active);
        if (plants.length) destination = plants[Math.floor(this.time / 14 + worker.phase) % plants.length].group.position;
      } else if (job === 'worker') destination = this.buildings.find((building) => building.type === 'workshop')?.group.position || destination;
      else if (job === 'trader') destination = this.marketPosition;
      const dx = destination.x - worker.group.position.x;
      const dz = destination.z - worker.group.position.z;
      const distance = Math.hypot(dx, dz);
      const moving = distance > 1.8 && job !== 'idle';
      if (moving) {
        const speed = job === 'trader' ? 3.3 : 2.5;
        worker.group.position.x += dx / distance * dt * speed;
        worker.group.position.z += dz / distance * dt * speed;
        worker.group.position.y = heightAt(worker.group.position.x, worker.group.position.z);
        worker.group.rotation.y = Math.atan2(dx, dz);
      }
      this.animateCharacter(worker, dt, moving ? 1 : 0, job !== 'idle' && !moving ? Math.sin(this.time * 4) : 0);
    }
    this.animateCharacter(this.merchant, dt, 0, Math.sin(this.time * 0.8) * 0.15);
    for (const building of this.buildings) {
      if (building.light) building.light.intensity = (building.type === 'campfire' ? 14 : 8) + Math.sin(this.time * 9 + building.x) * 2;
    }
  }

  animateCharacter(character, dt, movement, action = 0) {
    const parts = character.parts;
    if (!parts) return;
    const swing = Math.sin(this.time * 9) * 0.55 * movement;
    if (parts.leftLeg) parts.leftLeg.rotation.x = swing;
    if (parts.rightLeg) parts.rightLeg.rotation.x = -swing;
    if (parts.leftArm) parts.leftArm.rotation.x = -swing * 0.7;
    if (parts.rightArm) parts.rightArm.rotation.x = swing * 0.7 - action * 0.8;
    if (parts.body) parts.body.position.y = Math.abs(Math.sin(this.time * 9)) * 0.04 * movement;
  }

  dispose() {
    disposeObject(this.group);
    for (const object of [this.sky, this.water, this.rain, this.sun, this.sun.target, this.hemisphere, this.moon]) disposeObject(object);
    this.clouds.forEach((cloud) => disposeObject(cloud));
  }
}
