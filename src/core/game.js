import * as THREE from 'three';
import { GameState, RECIPES, RESOURCES } from './state.js';
import { World, heightAt, riverCenter } from '../world/world.js';
import { PlayerController, createEnemySpawns } from '../entities/entities.js';
import { createShelter, disposeObject } from '../assets/procedural.js';
import { AudioEngine } from '../assets/audio.js';
import { VFXSystem } from '../systems/vfx.js';
import { UI } from '../ui/ui.js';
import { isTouchDevice, MobileControls } from './mobile-controls.js';

const clamp = THREE.MathUtils.clamp;
const $ = (selector) => document.querySelector(selector);

function detectGraphicsProfile(renderer) {
  const gl = renderer.getContext();
  const extension = gl.getExtension('WEBGL_debug_renderer_info');
  const device = extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : '';
  const software = /swiftshader|llvmpipe|software|basic render/i.test(device);
  return { quality: software ? 'low' : 'high', software, device };
}

export class Game {
  constructor() {
    this.storage = window.localStorage;
    this.state = new GameState(this.storage);
    this.audio = new AudioEngine();
    this.mode = 'loading';
    this.input = { forward: false, back: false, left: false, right: false, sprint: false, dodge: false };
    this.keys = new Set();
    this.cameraYaw = 0;
    this.cameraPitch = 0.36;
    this.cameraDistance = 7.8;
    this.elapsed = 0;
    this.uiElapsed = 0;
    this.saveElapsed = 0;
    this.workerElapsed = 0;
    this.interaction = null;
    this.placement = null;
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.menuAngle = 0;
    this.lastFrameTime = performance.now();
    this.frameIndex = 0;
    this.initRenderer();
    this.ui = new UI({
      getState: () => this.state.data,
      start: (reset) => this.start(reset),
      pause: () => this.pause(),
      resume: () => this.resume(),
      save: () => this.save(true),
      menu: () => this.menu(),
      restart: () => this.start(true),
      action: (action, payload) => this.action(action, payload),
      panelOpen: () => { this.mode = 'panel'; if (document.pointerLockElement) document.exitPointerLock(); },
      panelClose: () => { if (this.mode === 'panel') this.mode = 'playing'; },
    });
    this.bindInput();
    this.buildWorld();
    this.state.subscribe((type, detail) => this.onStateEvent(type, detail));
    const hasSave = Boolean(this.storage.getItem('weijing.save.v3'));
    $('#continue-btn').disabled = !hasSave;
    this.mode = 'menu';
    this.ui.setLoading(false);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ canvas: $('#game-canvas'), antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 600);
    this.camera.position.set(8, 7, 16);
    window.addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight, false);
    });
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.graphics = detectGraphicsProfile(this.renderer);
  }

  buildWorld() {
    if (this.player) disposeObject(this.player.group);
    if (this.enemies) this.enemies.forEach((enemy) => disposeObject(enemy.group));
    if (this.world) this.world.dispose();
    if (this.vfx) this.vfx.dispose();
    this.world = new World(this.scene, this.renderer, this.graphics.quality);
    this.player = new PlayerController(this.scene);
    this.enemies = createEnemySpawns(this.scene);
    this.vfx = new VFXSystem(this.scene);
    this.world.discovered = new Set(this.state.data.discovered);
    if (!this.state.data.dead) {
      this.player.position.set(this.state.data.playerPosition.x || 1, 0, this.state.data.playerPosition.z || 8);
      this.player.position.y = heightAt(this.player.position.x, this.player.position.z);
    }
    for (const building of this.state.data.placedBuildings) {
      const position = new THREE.Vector3(building.x, heightAt(building.x, building.z), building.z);
      const created = this.world.addBuilding(building.type, position);
      if (created && building.rotation !== undefined) created.group.rotation.y = building.rotation;
    }
    this.state.data.workers.forEach((worker) => this.world.addWorker(worker));
    this.player.setTools(this.state.data.tools);
    this.updateCamera(1 / 60, true);
  }

  bindInput() {
    window.addEventListener('keydown', (event) => {
      if (['F5', 'Space', 'Tab'].includes(event.code)) event.preventDefault();
      this.keys.add(event.code);
      if (event.repeat) return;
      this.audio.unlock();
      if (event.code === 'Escape') {
        if (this.placement) this.cancelPlacement();
        else if (this.mode === 'panel') this.ui.closePanel();
        else if (this.mode === 'playing') this.pause();
        else if (this.mode === 'paused') this.resume();
      }
      if (this.mode !== 'playing') return;
      if (event.code === 'KeyE') this.interact();
      if (event.code === 'KeyC') this.ui.openPanel('craft');
      if (event.code === 'KeyB') this.ui.openPanel('build');
      if (event.code === 'KeyI') this.ui.openPanel('inventory');
      if (event.code === 'KeyT') this.ui.openPanel('team');
      if (event.code === 'KeyM') this.ui.openPanel('map');
      if (event.code === 'KeyH') this.ui.openPanel('help');
      if (event.code === 'Digit1') { this.state.eat(); this.audio.play('eat'); }
      if (event.code === 'Digit2') { const result = this.state.useWater(); this.audio.play(result.ok ? 'drink' : 'click'); if (!result.ok) this.ui.toast('水袋已空', result.reason, 'error'); }
      if (event.code === 'F5') this.save(true);
      if (event.code === 'Space') this.input.dodge = true;
      if (event.code === 'ArrowLeft') this.cameraYaw += 0.15;
      if (event.code === 'ArrowRight') this.cameraYaw -= 0.15;
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
      if (event.code === 'Space') this.input.dodge = false;
    });
    window.addEventListener('blur', () => { this.keys.clear(); if (this.mode === 'playing') this.pause(); });
    window.addEventListener('mousemove', (event) => {
      if (this.mode !== 'playing') return;
      if (document.pointerLockElement === this.renderer.domElement || event.buttons === 2) {
        this.cameraYaw -= event.movementX * 0.0024;
        this.cameraPitch = clamp(this.cameraPitch + event.movementY * 0.0018, 0.08, 0.95);
      }
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.mouse.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    });
    this.renderer.domElement.addEventListener('mousedown', (event) => {
      if (this.mode !== 'playing') return;
      this.audio.unlock();
      if (event.button === 0) {
        if (this.placement) this.confirmPlacement();
        else this.attack();
      }
      if (event.button === 2 && !document.pointerLockElement) this.renderer.domElement.requestPointerLock?.();
    });
    this.renderer.domElement.addEventListener('contextmenu', (event) => event.preventDefault());
    this.renderer.domElement.addEventListener('wheel', (event) => {
      if (this.mode !== 'playing') return;
      this.cameraDistance = clamp(this.cameraDistance + event.deltaY * 0.006, 4.2, 13);
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && this.mode === 'playing') this.ui.subtitle('按住右键拖动也可旋转视角', 1800);
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.save(); });
    window.addEventListener('beforeunload', () => this.save());
  }

  start(reset) {
    this.audio.unlock();
    this.audio.play('click');
    if (reset || this.state.data.dead) {
      this.state.reset();
      this.buildWorld();
    }
    this.state.data.dead = false;
    this.mode = 'playing';
    this.ui.showMenu(false);
    this.ui.setPaused(false);
    $('#death-screen').classList.add('hidden');
    this.ui.subtitle(reset ? '第 1 天 · 先采集木材、石料与纤维' : '欢迎回到河湾边境', 3500);
    this.save();
    try { this.renderer.domElement.requestPointerLock?.(); } catch { /* Pointer lock is optional. */ }
  }

  pause() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.keys.clear();
    this.ui.setPaused(true);
    if (document.pointerLockElement) document.exitPointerLock();
    this.save();
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.ui.setPaused(false);
    try { this.renderer.domElement.requestPointerLock?.(); } catch { /* Pointer lock is optional. */ }
  }

  menu() {
    this.save();
    this.mode = 'menu';
    this.ui.setPaused(false);
    this.ui.showMenu(true);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  save(notify = false) {
    if (!this.player || this.mode === 'loading') return;
    this.state.data.playerPosition = { x: this.player.position.x, z: this.player.position.z };
    const ok = this.state.save();
    if (notify) {
      this.audio.play('click');
      this.ui.toast(ok ? '旅程已保存' : '保存失败', ok ? '角色、营地与物品已写入本地存档。' : '浏览器存储不可用。', ok ? 'success' : 'error');
    }
    $('#autosave-indicator').style.opacity = '1';
    setTimeout(() => { $('#autosave-indicator').style.opacity = '.6'; }, 1200);
  }

  action(action, { id, resource, amount }) {
    const data = this.state.data;
    if (action === 'craft') {
      const result = this.state.craft(id);
      this.handleResult(result);
      if (result.ok) {
        this.audio.play('craft');
        this.vfx.burst(this.player.position.clone().add(new THREE.Vector3(0, 1, 0)), 'spark', 14);
        this.player.setTools(data.tools);
        this.ui.toast('制作完成', RECIPES.find((recipe) => recipe.id === id)?.name, 'success');
      }
    }
    if (action === 'build-start') {
      this.ui.closePanel();
      this.beginPlacement(id);
    }
    if (action === 'recruit') {
      const result = this.state.recruit();
      this.handleResult(result);
      if (result.ok) {
        this.world.addWorker(result.worker);
        this.audio.play('quest');
        this.ui.toast('新的伙伴', `${result.worker.name} 已加入营地`, 'success');
      }
    }
    if (action === 'assign') {
      const result = this.state.assign(id, resource);
      if (result.ok) this.world.setWorkerJob(id, resource);
    }
    if (action === 'sell') {
      const result = this.state.sell(resource, amount);
      this.handleResult(result);
      if (result.ok) {
        this.audio.play('coin');
        this.ui.toast('交易完成', `获得 ${result.coin} 铜币`, 'success');
      }
    }
    if (action === 'eat') {
      if (!this.state.eat()) this.ui.toast('没有野果', '去野外采集，或狩猎雾兽。', 'error');
      else this.audio.play('eat');
    }
    if (action === 'water') {
      const result = this.state.useWater();
      if (result.ok) this.audio.play('drink');
      else this.ui.toast('水袋已空', '可到月溪或营地水井取水。', 'error');
    }
    if (action === 'cook') {
      const result = this.state.cook();
      this.handleResult(result);
      if (result.ok) { this.audio.play('eat'); this.ui.toast('热食下肚', '生命、饥饿与体温得到恢复', 'success'); }
    }
    if (action === 'open-craft') this.ui.openPanel('craft');
    this.ui.renderPanel();
  }

  handleResult(result) {
    if (!result.ok) {
      this.audio.play('click');
      this.ui.toast('无法完成', result.reason, 'error');
    }
  }

  beginPlacement(type) {
    const recipe = RECIPES.find((entry) => entry.building === type);
    if (!recipe || !this.state.canAfford(recipe.cost)) {
      this.ui.toast('材料不足', '请先收集配方所需资源。', 'error');
      return;
    }
    const ghost = createShelter(type, 1);
    ghost.traverse((object) => {
      if (!object.isMesh) return;
      object.material = object.material.clone();
      object.material.transparent = true;
      object.material.opacity = 0.52;
      object.material.depthWrite = false;
      object.castShadow = false;
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.7, 1.85, 40), new THREE.MeshBasicMaterial({ color: 0x8fc395, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    ghost.add(ring);
    ghost.visible = false;
    this.scene.add(ghost);
    this.placement = { type, ghost, ring, valid: false, position: new THREE.Vector3(), reason: '' };
    if (document.pointerLockElement) document.exitPointerLock();
    this.ui.subtitle('移动鼠标选择位置 · 左键确认 · 右键取消', 4000);
  }

  updatePlacement() {
    if (!this.placement) return;
    this.raycaster.setFromCamera(this.mouse, this.camera);
    const hit = this.raycaster.intersectObject(this.world.terrain)[0];
    if (!hit) { this.placement.ghost.visible = false; return; }
    this.placement.position.copy(hit.point);
    this.placement.position.y = heightAt(hit.point.x, hit.point.z);
    this.placement.ghost.position.copy(this.placement.position);
    this.placement.ghost.visible = true;
    this.placement.reason = this.world.validPlacement(this.placement.type, this.placement.position, this.player.position);
    this.placement.valid = !this.placement.reason;
    this.placement.ring.material.color.set(this.placement.valid ? 0x8fc395 : 0xd77765);
  }

  confirmPlacement() {
    if (!this.placement?.valid) {
      if (this.placement?.reason) this.ui.toast('无法在这里建造', this.placement.reason, 'error');
      return;
    }
    const { type, position, ghost } = this.placement;
    const result = this.state.placeBuilding(type);
    if (!result.ok) { this.handleResult(result); this.cancelPlacement(); return; }
    const created = this.world.addBuilding(type, position.clone());
    this.state.data.placedBuildings.push({ type, x: position.x, z: position.z, rotation: created.group.rotation.y });
    this.audio.play('build');
    this.vfx.burst(position.clone().add(new THREE.Vector3(0, 0.4, 0)), 'wood', 22);
    this.vfx.ring(position.clone(), 0xe6bf79, 1.6);
    this.ui.toast('建筑落成', type === 'campfire' ? '篝火已点燃' : type === 'workshop' ? '工坊开始等待工人' : '木屋已建成', 'success');
    this.cancelPlacement();
    this.save();
  }

  cancelPlacement() {
    if (!this.placement) return;
    this.scene.remove(this.placement.ghost);
    this.placement = null;
  }

  attack() {
    if (!this.player.attack()) return;
    this.audio.play('attack');
    let hits = 0;
    for (const enemy of this.enemies) {
      if (enemy.state === 'dead') continue;
      const offset = enemy.group.position.clone().sub(this.player.position);
      const distance = offset.length();
      if (distance > 3.1) continue;
      const direction = offset.normalize();
      if (direction.dot(this.player.forward) < 0.15) continue;
      enemy.knockback(this.player.position);
      const damage = 20 + (this.state.data.tools.axe ? 5 : 0);
      const killed = enemy.hit(damage);
      this.vfx.burst(enemy.group.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 'blood', 9);
      this.vfx.ring(enemy.group.position.clone(), 0xc77964, 0.6);
      this.audio.play('hit');
      hits++;
      if (killed) {
        this.state.data.kills += 1;
        this.state.add('meat', 1);
        this.state.add('hide', 1);
        this.state.add('coin', 2);
        this.state.data.earned += 2;
        this.ui.toast('雾兽已被击退', '获得生肉 1 · 兽皮 1 · 铜币 2', 'success');
        enemy.respawn = 150;
      }
    }
    if (hits) this.state.checkQuest();
  }

  findInteraction() {
    if (this.mode !== 'playing') { this.interaction = null; return; }
    const interactable = this.world.nearestInteractable(this.player.position);
    if (interactable) {
      this.interaction = { type: interactable.type, target: interactable, name: interactable.name, detail: interactable.detail };
      return;
    }
    const waterDistance = Math.abs(this.player.position.x - riverCenter(this.player.position.z));
    if (waterDistance < 6.5 && waterDistance > 4.2) {
      this.interaction = { type: 'water', name: '月溪取水', detail: '装满水袋并恢复口渴' };
      return;
    }
    const resource = this.world.nearestResource(this.player.position);
    if (resource) {
      const needs = resource.type === 'wood' ? '石斧' : resource.type === 'stone' ? '石镐' : '';
      const has = resource.type === 'wood' ? this.state.data.tools.axe : resource.type === 'stone' ? this.state.data.tools.pick : true;
      this.interaction = { type: 'resource', target: resource, name: `${resource.handOnly ? '收集' : needs ? '采集' : '采摘'}${RESOURCES[resource.type].name}`, detail: resource.handOnly ? '徒手收集散落材料' : has ? `剩余 ${resource.amount} 次采集` : `需要${needs}` };
      return;
    }
    this.interaction = null;
  }

  interact() {
    if (!this.interaction) return;
    const { type, target } = this.interaction;
    if (type === 'market') { this.ui.openPanel('market'); this.audio.play('click'); return; }
    if (type === 'well' || type === 'water') { this.state.drink(); this.audio.play('drink'); this.vfx.burst(this.player.position.clone().add(new THREE.Vector3(0, 0.6, 0)), 'heal', 8); return; }
    if (type === 'ruin') {
      this.state.data.claimedRuins ||= [];
      if (!this.state.data.claimedRuins.includes('gate')) {
        this.state.data.claimedRuins.push('gate');
        this.state.add('coin', 12);
        this.state.data.earned += 12;
        this.audio.play('quest');
        this.ui.toast('发现无名门廊', '获得 12 铜币 · 区域已记录', 'success');
      } else this.ui.toast('无名门廊', '风穿过古老石柱，像一段无人记得的历史。');
      return;
    }
    if (type === 'resource') {
      const result = this.state.gather(target.type, 1, target.handOnly);
      this.handleResult(result);
      if (result.ok) {
        this.player.gather();
        this.world.harvest(target);
        const vfxType = target.type === 'wood' ? 'wood' : target.type === 'stone' ? 'stone' : 'leaf';
        this.vfx.burst(new THREE.Vector3(target.x, heightAt(target.x, target.z) + 0.7, target.z), vfxType, 12);
        this.audio.play(target.type === 'wood' ? 'chop' : target.type === 'stone' ? 'mine' : 'gather');
      }
    }
  }

  onStateEvent(type, detail) {
    if (type === 'hurt') { this.ui.damage(); this.audio.play('hurt'); }
    if (type === 'death') {
      this.mode = 'dead';
      this.state.data.resources.coin = Math.floor(this.state.data.resources.coin * 0.8);
      this.save();
      this.ui.showDeath(`你在第 ${this.state.data.day} 天倒下，采集 ${this.state.data.gathered.wood + this.state.data.gathered.stone + this.state.data.gathered.fiber} 份资源，留下 ${this.state.data.buildings.campfire + this.state.data.buildings.workshop + this.state.data.buildings.house} 座建筑。`);
      if (document.pointerLockElement) document.exitPointerLock();
      this.audio.play('death');
    }
    if (type === 'quest') {
      this.audio.play('quest');
      this.ui.toast('营地里程碑', this.state.questTitle(), 'success');
      this.ui.subtitle('你又向新生活迈进了一步', 2600);
    }
    if (type === 'craft' || type === 'recruit' || type === 'trade') this.save();
  }

  updateCamera(dt, immediate = false) {
    if (!this.player) return;
    const target = this.player.position.clone().add(new THREE.Vector3(0, 1.45, 0));
    const horizontal = Math.cos(this.cameraPitch) * this.cameraDistance;
    const desired = target.clone().add(new THREE.Vector3(Math.sin(this.cameraYaw) * horizontal, Math.sin(this.cameraPitch) * this.cameraDistance + 0.6, Math.cos(this.cameraYaw) * horizontal));
    desired.y = Math.max(desired.y, heightAt(desired.x, desired.z) + 1.1);
    if (immediate) this.camera.position.copy(desired);
    else this.camera.position.lerp(desired, 1 - Math.exp(-dt * 10));
    this.camera.lookAt(target);
  }

  frame() {
    const now = performance.now();
    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;
    this.frameIndex += 1;
    this.elapsed += dt;
    if (this.mode === 'menu') {
      this.menuAngle += dt * 0.035;
      const target = new THREE.Vector3(-3, heightAt(-3, -2) + 1.3, -2);
      this.camera.position.set(target.x + Math.sin(this.menuAngle) * 22, 9 + Math.sin(this.menuAngle * 0.6) * 2, target.z + Math.cos(this.menuAngle) * 22);
      this.camera.lookAt(target);
      this.world.update(dt, this.state.data, this.player.position);
      this.world.animateCharacter(this.player, dt, 0, 0);
    } else if (this.mode === 'playing') {
      this.input.forward = this.keys.has('KeyW');
      this.input.back = this.keys.has('KeyS');
      this.input.left = this.keys.has('KeyA');
      this.input.right = this.keys.has('KeyD');
      this.input.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      this.player.update(dt, this.input, this.cameraYaw, this.state.data.energy);
      this.state.tick(dt);
      this.world.update(dt, this.state.data, this.player.position);
      this.vfx.update(dt);
      this.updateCamera(dt);
      this.updatePlacement();
      this.findInteraction();
      for (const enemy of this.enemies) {
        const result = enemy.update(dt, this.player, this.world.buildings);
        if (result?.attack && this.player.dodgeTime <= 0) this.state.damage(result.damage);
        if (enemy.state === 'dead' && enemy.deadTime > 7 && enemy.respawn > 0) {
          enemy.respawn -= dt;
          if (enemy.respawn <= 0) {
            enemy.state = 'idle';
            enemy.health = 55;
            enemy.deadTime = 0;
            enemy.group.visible = true;
            enemy.group.rotation.z = 0;
            enemy.group.position.copy(enemy.spawn);
            enemy.respawn = 0;
          }
        }
      }
      this.workerElapsed += dt;
      if (this.workerElapsed >= 1) {
        const events = this.state.tickWorkers(this.workerElapsed);
        this.workerElapsed = 0;
        for (const event of events) {
          const worker = this.world.workers.find((entry) => entry.data.id === event.worker.id);
          if (worker) this.vfx.burst(worker.group.position.clone().add(new THREE.Vector3(0, 1, 0)), event.resource === 'plank' ? 'spark' : 'leaf', 5);
        }
      }
      const discovered = this.world.discover(this.player.position);
      if (discovered && !this.state.data.discovered.includes(discovered)) {
        this.state.data.discovered.push(discovered);
        this.audio.play('quest');
        this.ui.toast('发现新区域', discovered, 'success');
        this.save();
      }
      this.audio.update(dt, this.state.data);
      this.saveElapsed += dt;
      if (this.saveElapsed > 20) { this.saveElapsed = 0; this.save(); }
    } else {
      this.world.update(dt * 0.25, this.state.data, this.player.position);
      this.vfx.update(dt * 0.25);
    }
    this.uiElapsed += dt;
    if (this.uiElapsed > 0.16) {
      this.uiElapsed = 0;
      const markers = this.world.markers.map((marker) => ({ ...marker }));
      this.enemies.forEach((enemy) => { if (enemy.state !== 'dead' && enemy.group.position.distanceTo(this.player.position) < 30) markers.push({ x: enemy.group.position.x, z: enemy.group.position.z, color: '#bd6f60' }); });
      this.world.workers.forEach((worker) => markers.push({ x: worker.group.position.x, z: worker.group.position.z, color: '#8faf93' }));
      this.ui.update(this.state.data, { player: this.player.position, interaction: this.interaction, heading: this.cameraYaw, location: this.locationName(), markers });
    }
    if (this.renderer.shadowMap.enabled && this.frameIndex % (this.mode === 'playing' ? 3 : 8) === 0) this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  locationName() {
    const position = this.player.position;
    if (Math.hypot(position.x, position.z) < 18) return '河湾营地';
    if (Math.abs(position.x - riverCenter(position.z)) < 10) return '月溪';
    if (Math.hypot(position.x - 57, position.z - 44) < 24) return '无名门廊';
    if (position.x > 18 && position.z > 10) return '灰岩坡';
    return '低语松林';
  }
}
