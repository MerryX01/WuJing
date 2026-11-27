import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function prepareGeometry(mesh, matrix) {
  let geometry = mesh.geometry.clone();
  if (geometry.index) geometry = geometry.toNonIndexed();
  geometry.applyMatrix4(matrix);
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  if (!geometry.attributes.uv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2));
  if (mesh.material.vertexColors) {
    if (!geometry.attributes.color) geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1), 3));
  } else {
    geometry.deleteAttribute('color');
  }
  for (const name of Object.keys(geometry.attributes)) {
    if (!['position', 'normal', 'uv', 'color'].includes(name)) geometry.deleteAttribute(name);
  }
  return geometry;
}

export function compactStaticGroup(root, preserve = []) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const buckets = new Map();
  const protectedObjects = new Set(preserve);
  root.traverse((object) => {
    if (!object.isMesh || Array.isArray(object.material) || object.material.isShaderMaterial) return;
    let parent = object.parent;
    while (parent && parent !== root) {
      if (protectedObjects.has(parent)) return;
      parent = parent.parent;
    }
    const key = object.material.uuid;
    if (!buckets.has(key)) buckets.set(key, { material: object.material, meshes: [] });
    buckets.get(key).meshes.push(object);
  });
  const removed = new Set();
  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;
    const geometries = bucket.meshes.map((mesh) => prepareGeometry(mesh, inverse.clone().multiply(mesh.matrixWorld)));
    const merged = mergeGeometries(geometries, false);
    geometries.forEach((geometry) => geometry.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.castShadow = bucket.meshes.some((entry) => entry.castShadow);
    mesh.receiveShadow = bucket.meshes.some((entry) => entry.receiveShadow);
    mesh.name = `${root.name || 'Static'} merged ${bucket.material.type}`;
    bucket.meshes.forEach((entry) => { removed.add(entry); entry.removeFromParent(); });
    root.add(mesh);
  }
  return removed.size;
}

export function compactCharacter(character) {
  const parts = character.parts;
  if (!parts) return;
  if (parts.body) compactStaticGroup(parts.body, [parts.head, parts.tail].filter(Boolean));
  if (parts.head) compactStaticGroup(parts.head);
  for (const arm of [parts.leftArm, parts.rightArm]) if (arm) compactStaticGroup(arm);
  for (const leg of parts.legs || [parts.leftLeg, parts.rightLeg]) {
    if (!leg) continue;
    compactStaticGroup(leg, leg.userData.knee ? [leg.userData.knee] : []);
    if (leg.userData.knee) compactStaticGroup(leg.userData.knee);
  }
  if (parts.tail) compactStaticGroup(parts.tail);
}
