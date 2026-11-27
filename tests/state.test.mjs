import test from 'node:test';
import assert from 'node:assert/strict';
import { GameState, RECIPES } from '../src/core/state.js';

class MemoryStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.get(key) || null; }
  setItem(key, value) { this.data.set(key, value); }
}

const funded = (state) => {
  Object.assign(state.data.resources, { wood: 50, stone: 50, fiber: 50, plank: 10, coin: 100, berry: 5 });
};

test('new character is poor and cannot harvest wood without an axe', () => {
  const game = new GameState(new MemoryStorage());
  assert.equal(game.data.resources.wood, 0);
  assert.equal(game.data.tools.axe, false);
  assert.equal(game.gather('wood').ok, false);
  assert.equal(game.gather('fiber').ok, true);
  assert.equal(game.gather('wood', 1, true).ok, true);
  assert.equal(game.data.resources.wood, 1);
});

test('crafting is atomic and cannot duplicate tools', () => {
  const game = new GameState(new MemoryStorage());
  funded(game);
  assert.equal(game.craft('axe').ok, true);
  assert.equal(game.data.resources.wood, 47);
  assert.equal(game.data.tools.axe, true);
  assert.equal(game.craft('axe').ok, false);
  assert.equal(game.data.resources.wood, 47);
});

test('gathering respects tools and updates milestones', () => {
  const game = new GameState(new MemoryStorage());
  funded(game);
  game.craft('axe');
  game.craft('pick');
  game.gather('wood', 5);
  game.gather('stone', 4);
  game.gather('fiber', 3);
  assert.equal(game.data.questStage, 3);
  assert.ok(game.data.earned >= 10);
});

test('building costs are charged and repeat structures are allowed within limits', () => {
  const game = new GameState(new MemoryStorage());
  funded(game);
  const recipe = RECIPES.find((entry) => entry.building === 'campfire');
  assert.equal(game.placeBuilding('campfire').ok, true);
  assert.equal(game.placeBuilding('campfire').ok, true);
  assert.equal(game.data.buildings.campfire, 2);
  assert.equal(game.data.resources.wood, 50 - recipe.cost.wood * 2);
  game.add('wood', 20);
  game.add('stone', 20);
  assert.equal(game.placeBuilding('campfire').ok, true);
  assert.equal(game.placeBuilding('campfire').ok, false);
});

test('recruitment, jobs and production form a sustainable loop', () => {
  const game = new GameState(new MemoryStorage());
  funded(game);
  const recruited = game.recruit();
  assert.equal(recruited.ok, true);
  assert.equal(game.data.resources.coin, 76);
  game.assign(recruited.worker.id, 'worker');
  game.placeBuilding('workshop');
  const before = game.data.resources.wood;
  game.tickWorkers(15);
  assert.equal(game.data.resources.wood, before - 2);
  assert.ok(game.data.resources.plank >= 10);
  assert.equal(game.data.produced, 2);
});

test('market sale cannot create currency or sell missing resources', () => {
  const game = new GameState(new MemoryStorage());
  funded(game);
  const coin = game.data.resources.coin;
  assert.equal(game.sell('plank', 5).ok, true);
  assert.equal(game.data.resources.coin, coin + 20);
  assert.equal(game.sell('plank', 5).ok, true);
  assert.equal(game.data.resources.coin, coin + 40);
  const stable = game.data.resources.coin;
  assert.equal(game.sell('plank', 5).ok, false);
  assert.equal(game.data.resources.coin, stable);
});

test('save and restore retains character, structures and companions', () => {
  const storage = new MemoryStorage();
  const game = new GameState(storage);
  funded(game);
  game.recruit();
  game.placeBuilding('campfire');
  game.data.playerPosition = { x: 22, z: -18 };
  game.data.placedBuildings.push({ type: 'campfire', x: 4, z: 4, rotation: 0 });
  game.save();
  const restored = new GameState(storage);
  assert.equal(restored.data.workers.length, 1);
  assert.equal(restored.data.buildings.campfire, 1);
  assert.deepEqual(restored.data.playerPosition, { x: 22, z: -18 });
  assert.equal(restored.data.placedBuildings[0].x, 4);
});

test('survival stats decay and damage can end a life without deleting the camp', () => {
  const game = new GameState(new MemoryStorage());
  const health = game.data.health;
  game.tick(10);
  assert.ok(game.data.hunger < 100);
  assert.ok(game.data.thirst < 100);
  game.damage(health);
  assert.equal(game.data.dead, true);
  game.reset();
  assert.equal(game.data.dead, false);
  assert.equal(game.data.day, 1);
});

test('corrupt storage falls back to a valid initial state', () => {
  const storage = new MemoryStorage();
  storage.setItem('weijing.save.v3', '{broken');
  const game = new GameState(storage);
  assert.equal(game.data.version, 3);
  assert.equal(game.data.health, 100);
});
