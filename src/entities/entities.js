import * as THREE from 'three';
import { createPlayer, createWolf, createWeapon } from '../assets/procedural.js';
import { compactCharacter } from '../assets/optimize.js';
import { heightAt, riverCenter } from '../world/world.js';

const clamp = THREE.MathUtils.clamp;
const damp = THREE.MathUtils.damp;

export class PlayerController {
  constructor(scene) {
    this.character = createPlayer();
    compactCharacter(this.character);
    this.group = this.character.group;
    this.group.position.set(1, heightAt(1, 8), 8);
    this.group.rotation.y = Math.PI;
    scene.add(this.group);
    this.position = this.group.position;
    this.velocity = new THREE.Vector3();
    this.heading = Math.PI;
    this.attackTime = 0;
    this.attackCooldown = 0;
    this.gatherTime = 0;
    this.dodgeTime = 0;
    this.dodgeCooldown = 0;
    this.dodgeDirection = new THREE.Vector3();
    this.moving = 0;
    this.phase = 0;
    this.axe = createWeapon('axe');
    this.pick = createWeapon('pick');
    const mount = this.character.weaponMount;
    if (mount) {
      mount.add(this.axe, this.pick);
      this.axe.visible = false;
      this.pick.visible = false;
    }
  }

  update(dt, input, cameraYaw, energy) {
    this.phase += dt;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    const forward = new THREE.Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    const right = new THREE.Vector3(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    const direction = new THREE.Vector3();
    direction.addScaledVector(forward, Number(input.forward) - Number(input.back));
    direction.addScaledVector(right, Number(input.right) - Number(input.left));
    if (direction.lengthSq() > 0) direction.normalize();

    if (input.dodge && this.dodgeCooldown <= 0 && this.dodgeTime <= 0) {
      this.dodgeDirection.copy(direction.lengthSq() ? direction : new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)));
      this.dodgeTime = 0.42;
      this.dodgeCooldown = 1.4;
    }

    let speed = 0;
    if (this.dodgeTime > 0) {
      this.dodgeTime -= dt;
      this.velocity.copy(this.dodgeDirection).multiplyScalar(10.5);
      this.group.position.y = heightAt(this.group.position.x, this.group.position.z) + Math.sin((1 - this.dodgeTime / 0.42) * Math.PI) * 0.22;
      speed = 1.4;
    } else {
      const sprinting = input.sprint && energy > 5 && direction.lengthSq() > 0;
      speed = sprinting ? 6.2 : 3.7;
      this.velocity.lerp(direction.multiplyScalar(speed), 1 - Math.exp(-dt * 12));
      this.group.position.y = heightAt(this.group.position.x, this.group.position.z);
    }

    if (direction.lengthSq() > 0 && this.dodgeTime <= 0) this.heading = Math.atan2(direction.x, direction.z);
    if (this.dodgeTime > 0) this.heading = Math.atan2(this.dodgeDirection.x, this.dodgeDirection.z);
    this.group.rotation.y = damp(this.group.rotation.y, this.heading, 14, dt);
    this.position.addScaledVector(this.velocity, dt);
    this.position.x = clamp(this.position.x, -103, 103);
    this.position.z = clamp(this.position.z, -103, 103);
    const waterDistance = Math.abs(this.position.x - riverCenter(this.position.z));
    if (waterDistance < 4.5) {
      this.position.x = riverCenter(this.position.z) + Math.sign(this.position.x - riverCenter(this.position.z)) * 4.5;
      this.velocity.multiplyScalar(0.2);
    }
    this.moving = damp(this.moving, this.velocity.length() / 4, 8, dt);

    if (this.attackTime > 0) {
      this.attackTime -= dt;
      const progress = 1 - this.attackTime / 0.52;
      this.character.parts.rightArm.rotation.x = -Math.sin(progress * Math.PI) * 2.1;
      this.character.parts.rightArm.rotation.z = -Math.sin(progress * Math.PI) * 0.45;
      this.character.parts.body.rotation.y = Math.sin(progress * Math.PI) * -0.28;
    } else if (this.gatherTime > 0) {
      this.gatherTime -= dt;
      const progress = 1 - this.gatherTime / 0.5;
      this.character.parts.rightArm.rotation.x = -Math.abs(Math.sin(progress * Math.PI * 2)) * 1.8;
      this.character.parts.body.rotation.x = Math.sin(progress * Math.PI) * 0.18;
    } else {
      const swing = Math.sin(this.phase * 10) * 0.6 * this.moving;
      this.character.parts.leftLeg.rotation.x = swing;
      this.character.parts.rightLeg.rotation.x = -swing;
      this.character.parts.leftArm.rotation.x = -swing * 0.75;
      this.character.parts.rightArm.rotation.x = swing * 0.75;
      this.character.parts.body.rotation.y = damp(this.character.parts.body.rotation.y, 0, 10, dt);
      this.character.parts.body.rotation.x = damp(this.character.parts.body.rotation.x, 0, 10, dt);
      this.character.parts.body.position.y = Math.abs(Math.sin(this.phase * 10)) * 0.045 * this.moving;
    }
  }

  attack() {
    if (this.attackCooldown > 0 || this.dodgeTime > 0) return false;
    this.attackTime = 0.52;
    this.attackCooldown = 0.62;
    this.gatherTime = 0;
    return true;
  }

  gather() {
    if (this.attackTime > 0 || this.gatherTime > 0) return false;
    this.gatherTime = 0.5;
    return true;
  }

  setTools(tools) {
    if (this.character.weaponMount) {
      this.axe.visible = tools.axe;
      this.pick.visible = tools.pick;
    }
  }

  get forward() {
    return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
  }
}

export class WolfController {
  constructor(scene, spawn, index) {
    this.character = createWolf();
    compactCharacter(this.character);
    this.group = this.character.group;
    this.spawn = spawn.clone();
    this.group.position.copy(spawn);
    this.group.position.y = heightAt(spawn.x, spawn.z);
    this.group.rotation.y = this.randomAngle(index);
    scene.add(this.group);
    this.index = index;
    this.health = 55;
    this.state = 'idle';
    this.cooldown = index * 0.7;
    this.phase = index * 1.7;
    this.deadTime = 0;
    this.respawn = 0;
    this.patrolTarget = spawn.clone();
    this.hitFlash = 0;
    this.attackAnim = 0;
  }

  randomAngle(index) { return index * 2.399; }

  update(dt, player, buildings) {
    this.phase += dt;
    this.cooldown -= dt;
    if (this.state === 'dead') {
      this.deadTime += dt;
      this.group.rotation.z = damp(this.group.rotation.z, Math.PI / 2, 6, dt);
      this.group.position.y = heightAt(this.group.position.x, this.group.position.z) + 0.1;
      if (this.deadTime > 7) this.group.visible = false;
      return;
    }
    const distance = this.group.position.distanceTo(player.position);
    if (distance < 15 && player.position.y > -2) this.state = 'chase';
    if (distance > 27) this.state = 'idle';
    let moving = false;
    if (this.state === 'chase') {
      const direction = player.position.clone().sub(this.group.position);
      direction.y = 0;
      direction.normalize();
      if (distance > 2.1) {
        const speed = distance < 6 ? 4.3 : 3.4;
        const next = this.group.position.clone().addScaledVector(direction, dt * speed);
        const blocked = buildings.some((building) => Math.hypot(next.x - building.x, next.z - building.z) < building.radius + 0.7);
        if (!blocked && Math.abs(next.x - riverCenter(next.z)) > 5) {
          this.group.position.copy(next);
          moving = true;
        } else {
          this.group.position.x += direction.z * dt * speed;
          this.group.position.z -= direction.x * dt * speed;
          moving = true;
        }
        this.group.rotation.y = damp(this.group.rotation.y, Math.atan2(direction.x, direction.z), 8, dt);
      } else if (this.cooldown <= 0) {
        this.cooldown = 1.65;
        this.attackAnim = 0.45;
        return { attack: true, damage: 8 + (this.index % 3) * 2 };
      }
    } else {
      if (this.group.position.distanceTo(this.patrolTarget) < 1.2 || this.phase % 8 < dt) {
        this.patrolTarget.set(this.spawn.x + Math.sin(this.phase * 0.33) * 6, 0, this.spawn.z + Math.cos(this.phase * 0.27) * 6);
      }
      const direction = this.patrolTarget.clone().sub(this.group.position);
      direction.y = 0;
      if (direction.length() > 1) {
        direction.normalize();
        this.group.position.addScaledVector(direction, dt * 0.65);
        this.group.rotation.y = damp(this.group.rotation.y, Math.atan2(direction.x, direction.z), 3, dt);
        moving = true;
      }
    }
    this.group.position.y = heightAt(this.group.position.x, this.group.position.z);
    this.animate(dt, moving);
    return null;
  }

  animate(dt, moving) {
    const swing = Math.sin(this.phase * (moving ? 11 : 2)) * (moving ? 0.65 : 0.06);
    this.character.parts.legs.forEach((leg, index) => { leg.rotation.x = index % 2 ? -swing : swing; });
    this.character.parts.body.position.y = moving ? Math.abs(Math.sin(this.phase * 11)) * 0.07 : Math.sin(this.phase * 2) * 0.015;
    this.character.parts.tail.rotation.y = Math.sin(this.phase * 4) * 0.25;
    this.attackAnim = Math.max(0, this.attackAnim - dt);
    this.character.parts.head.rotation.x = this.attackAnim > 0 ? -Math.sin((1 - this.attackAnim / 0.45) * Math.PI) * 0.7 : 0;
    this.hitFlash = Math.max(0, this.hitFlash - dt);
  }

  hit(damage) {
    if (this.state === 'dead') return false;
    this.health -= damage;
    this.hitFlash = 0.15;
    if (this.health <= 0) {
      this.state = 'dead';
      this.deadTime = 0;
      return true;
    }
    const away = this.group.position.clone().sub(this.lastAttacker || new THREE.Vector3()).normalize();
    this.group.position.addScaledVector(away, 0.5);
    this.state = 'chase';
    return false;
  }

  knockback(position) { this.lastAttacker = position.clone(); }
}

export function createEnemySpawns(scene) {
  const points = [[34, 24], [43, 35], [62, 28], [24, -25], [55, 55]];
  return points.map(([x, z], index) => new WolfController(scene, new THREE.Vector3(x, 0, z), index));
}
