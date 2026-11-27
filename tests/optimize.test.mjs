import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { compactCharacter, compactStaticGroup } from '../src/assets/optimize.js';

function box(group, material, x = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  mesh.position.x = x;
  group.add(mesh);
  return mesh;
}

test('static compaction merges matching materials and preserves animated subtrees', () => {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const root = new THREE.Group();
  const preserved = new THREE.Group();
  root.add(box(root, material, -1), box(root, material, 1), preserved);
  box(preserved, material, -2);
  box(preserved, material, 2);

  assert.equal(compactStaticGroup(root, [preserved]), 2);
  assert.equal(root.children.length, 2);
  assert.equal(preserved.children.length, 2);
  const merged = root.children.find((child) => child !== preserved);
  assert.ok(merged.isMesh);
  merged.geometry.computeBoundingBox();
  assert.equal(merged.geometry.boundingBox.min.x, -1.5);
  assert.equal(merged.geometry.boundingBox.max.x, 1.5);
});

test('character compaction keeps every wolf leg and knee independently animatable', () => {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const root = new THREE.Group();
  const parts = { body: new THREE.Group(), head: new THREE.Group(), legs: [], tail: new THREE.Group() };
  root.add(parts.body, parts.head, parts.tail);
  box(parts.body, material);
  box(parts.body, material, 1);
  box(parts.head, material);
  box(parts.head, material, 1);
  box(parts.tail, material);
  box(parts.tail, material, 1);
  for (let i = 0; i < 4; i++) {
    const leg = new THREE.Group();
    const knee = new THREE.Group();
    leg.userData.knee = knee;
    leg.add(knee);
    root.add(leg);
    parts.legs.push(leg);
    box(leg, material);
    box(leg, material, 1);
    box(knee, material);
    box(knee, material, 1);
  }
  compactCharacter({ group: root, parts });

  assert.equal(parts.legs.length, 4);
  for (const leg of parts.legs) {
    assert.ok(leg.isGroup);
    assert.ok(leg.userData.knee.isGroup);
    assert.equal(leg.children.length, 2);
    assert.equal(leg.userData.knee.children.length, 1);
  }
  assert.equal(parts.body.children.length, 1);
  assert.equal(parts.head.children.length, 1);
  assert.equal(parts.tail.children.length, 1);
});
