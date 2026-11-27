export const RESOURCES = {
  wood: { name: '木材', icon: 'wood', color: '#b48a59' },
  stone: { name: '石料', icon: 'stone', color: '#a9b1ad' },
  fiber: { name: '纤维', icon: 'fiber', color: '#8fae78' },
  berry: { name: '野果', icon: 'berry', color: '#bc6d82' },
  meat: { name: '生肉', icon: 'meat', color: '#c1786c' },
  hide: { name: '兽皮', icon: 'hide', color: '#9b7657' },
  plank: { name: '木板', icon: 'plank', color: '#d5b17a' },
  water: { name: '清水', icon: 'water', color: '#78b8c9' },
  coin: { name: '铜币', icon: 'coin', color: '#e3b95f' },
};

export const RECIPES = [
  { id: 'axe', name: '石斧', description: '砍伐木材的工具', cost: { wood: 3, stone: 2, fiber: 2 }, tool: 'axe' },
  { id: 'pick', name: '石镐', description: '开采石料的工具', cost: { wood: 3, stone: 3, fiber: 2 }, tool: 'pick' },
  { id: 'campfire', name: '篝火', description: '烹饪、取暖与夜间照明', cost: { wood: 5, stone: 4 }, building: 'campfire' },
  { id: 'workshop', name: '工坊', description: '将木材加工为木板', cost: { wood: 10, stone: 6, fiber: 2 }, building: 'workshop' },
  { id: 'house', name: '木屋', description: '遮风避雨的长期住所', cost: { plank: 12, stone: 8, fiber: 4 }, building: 'house' },
];

export const BUILDINGS = {
  campfire: { name: '篝火', radius: 1.8, snap: false },
  workshop: { name: '工坊', radius: 2.8, snap: false },
  house: { name: '木屋', radius: 3.4, snap: false },
};

export const JOBS = {
  idle: { name: '休息', income: 0 },
  woodcutter: { name: '伐木', income: 0 },
  gatherer: { name: '采集', income: 0 },
  worker: { name: '加工', income: 0 },
  trader: { name: '行商', income: 6 },
};

const initialState = () => ({
  version: 3,
  resources: { wood: 0, stone: 0, fiber: 0, berry: 3, meat: 0, hide: 0, plank: 0, water: 2, coin: 0 },
  tools: { axe: false, pick: false },
  buildings: { campfire: 0, workshop: 0, house: 0 },
  placedBuildings: [],
  workers: [],
  health: 100,
  hunger: 100,
  thirst: 100,
  warmth: 100,
  energy: 100,
  day: 1,
  clock: 8 * 60,
  weather: 'clear',
  weatherBlend: 0,
  kills: 0,
  gathered: { wood: 0, stone: 0, fiber: 0, berry: 0 },
  crafted: 0,
  produced: 0,
  earned: 0,
  questStage: 0,
  discovered: ['河湾营地'],
  history: [],
  playSeconds: 0,
  playerPosition: { x: 1, z: 8 },
  dead: false,
});

export class GameState {
  constructor(storage) {
    this.storage = storage;
    this.listeners = new Set();
    this.data = this.load();
  }

  load() {
    try {
      const raw = this.storage?.getItem('weijing.save.v3');
      if (!raw) return initialState();
      const parsed = JSON.parse(raw);
      if (parsed.version !== 3) return initialState();
      return {
        ...initialState(),
        ...parsed,
        resources: { ...initialState().resources, ...parsed.resources },
        tools: { ...initialState().tools, ...parsed.tools },
        buildings: { ...initialState().buildings, ...parsed.buildings },
        gathered: { ...initialState().gathered, ...parsed.gathered },
        history: Array.isArray(parsed.history) ? parsed.history.slice(-40) : [],
        workers: Array.isArray(parsed.workers) ? parsed.workers : [],
        placedBuildings: Array.isArray(parsed.placedBuildings) ? parsed.placedBuildings : [],
      };
    } catch {
      return initialState();
    }
  }

  save() {
    try {
      this.storage?.setItem('weijing.save.v3', JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }

  reset() {
    this.data = initialState();
    this.save();
    this.emit('reset');
    this.emit('change');
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(type, detail = {}) {
    for (const listener of this.listeners) listener(type, detail);
  }

  log(message, type = 'info') {
    this.data.history.push({ message, type, day: this.data.day, time: Math.floor(this.data.clock) });
    if (this.data.history.length > 40) this.data.history.shift();
  }

  add(resource, amount = 1) {
    if (!RESOURCES[resource] || amount <= 0) return false;
    this.data.resources[resource] = Math.min(999, this.data.resources[resource] + amount);
    this.emit('change');
    return true;
  }

  canAfford(cost) {
    return Object.entries(cost).every(([key, amount]) => this.data.resources[key] >= amount);
  }

  pay(cost) {
    if (!this.canAfford(cost)) return false;
    for (const [key, amount] of Object.entries(cost)) this.data.resources[key] -= amount;
    return true;
  }

  gather(type, amount = 1, byHand = false) {
    if (this.data.dead || amount <= 0) return { ok: false, reason: '当前无法采集' };
    const requiredTool = type === 'wood' ? 'axe' : type === 'stone' ? 'pick' : null;
    if (requiredTool && !this.data.tools[requiredTool] && !byHand) {
      return { ok: false, reason: requiredTool === 'axe' ? '需要先制作石斧' : '需要先制作石镐' };
    }
    const drops = type === 'wood' ? ['wood'] : type === 'stone' ? ['stone'] : type === 'berry' ? ['berry', 'berry'] : ['fiber', 'fiber'];
    drops.forEach((item) => this.add(item, amount));
    if (this.data.gathered[type] !== undefined) this.data.gathered[type] += amount;
    this.useEnergy(type === 'berry' || type === 'fiber' ? 2 : 5);
    this.checkQuest();
    this.emit('gather', { type, amount });
    return { ok: true, amount };
  }

  craft(id) {
    const recipe = RECIPES.find((entry) => entry.id === id);
    if (!recipe) return { ok: false, reason: '未知配方' };
    const maxBuilding = recipe.building === 'campfire' ? 3 : 2;
    if ((recipe.tool && this.data.tools[recipe.tool]) || (recipe.building && this.data.buildings[recipe.building] >= maxBuilding)) {
      return { ok: false, reason: '已经拥有' };
    }
    if (!this.canAfford(recipe.cost)) return { ok: false, reason: '材料不足' };
    this.pay(recipe.cost);
    if (recipe.tool) this.data.tools[recipe.tool] = true;
    if (recipe.building) this.data.buildings[recipe.building] += 1;
    this.data.crafted += 1;
    this.log(`制作了${recipe.name}`, 'craft');
    this.useEnergy(3);
    this.checkQuest();
    this.emit('craft', { id });
    return { ok: true };
  }

  placeBuilding(type) {
    if (!BUILDINGS[type]) return { ok: false, reason: '未知建筑' };
    const recipe = RECIPES.find((entry) => entry.building === type);
    if (this.data.buildings[type] >= (type === 'campfire' ? 3 : 2)) return { ok: false, reason: '已达到建造上限' };
    return this.craft(recipe.id);
  }

  recruit(cost = 24) {
    if (this.data.workers.length >= 3) return { ok: false, reason: '团队已达上限' };
    if (this.data.resources.coin < cost) return { ok: false, reason: '招募需要 24 铜币' };
    this.data.resources.coin -= cost;
    const names = ['阿禾', '林霁', '桑叔'];
    const worker = {
      id: `npc_${Date.now()}_${this.data.workers.length}`,
      name: names[this.data.workers.length],
      job: 'idle',
      stamina: 100,
      cooldown: 0,
    };
    this.data.workers.push(worker);
    this.log(`${worker.name} 加入了营地`, 'social');
    this.checkQuest();
    this.emit('recruit', { worker });
    return { ok: true, worker };
  }

  assign(workerId, job) {
    if (!JOBS[job]) return { ok: false, reason: '未知工作' };
    const worker = this.data.workers.find((entry) => entry.id === workerId);
    if (!worker) return { ok: false, reason: '成员不存在' };
    worker.job = job;
    this.emit('change');
    return { ok: true };
  }

  tickWorkers(dt) {
    if (this.data.dead) return [];
    const events = [];
    for (const worker of this.data.workers) {
      if (worker.job === 'idle') continue;
      worker.cooldown -= dt;
      if (worker.cooldown > 0) continue;
      worker.cooldown = worker.job === 'trader' ? 20 : 14;
      let output = null;
      if (worker.job === 'woodcutter' && this.data.tools.axe) output = ['wood', 2];
      if (worker.job === 'gatherer') output = ['fiber', 2];
      if (worker.job === 'worker' && this.data.buildings.workshop > 0 && this.data.resources.wood >= 2) {
        this.data.resources.wood -= 2;
        output = ['plank', 2];
        this.data.produced += 2;
      }
      if (worker.job === 'trader') output = ['coin', JOBS.trader.income];
      if (output) {
        this.add(output[0], output[1]);
        if (output[0] === 'coin') this.data.earned += output[1];
        events.push({ worker, resource: output[0], amount: output[1] });
        this.log(`${worker.name} 完成了${RESOURCES[output[0]].name}工作`, 'work');
      }
    }
    this.checkQuest();
    return events;
  }

  eat() {
    if (this.data.resources.berry <= 0) return false;
    this.data.resources.berry -= 1;
    this.data.hunger = Math.min(100, this.data.hunger + 18);
    this.data.health = Math.min(100, this.data.health + 3);
    this.emit('consume', { type: 'berry' });
    return true;
  }

  cook() {
    if (this.data.buildings.campfire <= 0 || this.data.resources.meat <= 0) return { ok: false, reason: '需要篝火和生肉' };
    this.data.resources.meat -= 1;
    this.data.hunger = Math.min(100, this.data.hunger + 45);
    this.data.health = Math.min(100, this.data.health + 12);
    this.data.warmth = Math.min(100, this.data.warmth + 20);
    this.emit('consume', { type: 'meat' });
    return { ok: true };
  }

  drink() {
    this.data.resources.water = Math.min(9, this.data.resources.water + 1);
    this.data.thirst = 100;
    this.emit('consume', { type: 'water' });
    return true;
  }

  useWater() {
    if (this.data.resources.water <= 0) return { ok: false, reason: '水袋已空，可到河边取水' };
    this.data.resources.water -= 1;
    this.data.thirst = 100;
    this.emit('consume', { type: 'water' });
    return { ok: true };
  }

  sell(resource, amount = 1) {
    if (!['wood', 'stone', 'fiber', 'plank', 'hide', 'berry'].includes(resource)) return { ok: false, reason: '商人暂不收购' };
    const value = { wood: 1, stone: 2, fiber: 1, plank: 4, hide: 7, berry: 2 }[resource];
    const actual = Math.min(amount, this.data.resources[resource]);
    if (actual <= 0) return { ok: false, reason: '没有可出售的物品' };
    this.data.resources[resource] -= actual;
    this.data.resources.coin += actual * value;
    this.data.earned += actual * value;
    this.log(`出售 ${actual} ${RESOURCES[resource].name}，获得 ${actual * value} 铜币`, 'trade');
    this.checkQuest();
    this.emit('trade', { resource, amount: actual, coin: actual * value });
    return { ok: true, coin: actual * value };
  }

  damage(amount) {
    if (this.data.dead) return;
    this.data.health = Math.max(0, this.data.health - amount);
    if (this.data.health <= 0) {
      this.data.dead = true;
      this.log('你在边境的寒风中倒下了', 'death');
      this.emit('death');
    }
    this.emit('hurt', { amount });
  }

  heal(amount) {
    this.data.health = Math.min(100, this.data.health + amount);
  }

  useEnergy(amount) {
    this.data.energy = Math.max(0, this.data.energy - amount);
  }

  tick(dt) {
    if (this.data.dead) return;
    this.data.playSeconds += dt;
    this.data.clock += dt * 2.2;
    if (this.data.clock >= 24 * 60) {
      this.data.clock -= 24 * 60;
      this.data.day += 1;
      this.log(`第 ${this.data.day} 天开始了`, 'day');
      this.save();
    }
    this.data.hunger = Math.max(0, this.data.hunger - dt * 0.11);
    this.data.thirst = Math.max(0, this.data.thirst - dt * 0.16);
    this.data.energy = Math.min(100, this.data.energy + dt * 0.22);
    const hour = this.data.clock / 60;
    const night = hour < 6 || hour > 19;
    const sheltered = this.data.buildings.house > 0;
    const nearFire = this.data.buildings.campfire > 0 && !night;
    if (night) this.data.warmth = Math.max(0, this.data.warmth - dt * (sheltered ? 0.08 : nearFire ? 0.2 : 0.55));
    else this.data.warmth = Math.min(100, this.data.warmth + dt * 0.35);
    if (this.data.hunger <= 0 || this.data.thirst <= 0 || this.data.warmth <= 0) this.data.health = Math.max(0, this.data.health - dt * 0.7);
    if (this.data.health <= 0) this.damage(0);
    const cycle = (this.data.playSeconds % 180) / 180;
    this.data.weatherBlend = Math.min(1, this.data.weatherBlend + (cycle > 0.55 && cycle < 0.82 ? dt * 0.012 : -dt * 0.008));
    if (cycle > 0.56 && this.data.weather === 'clear') {
      this.data.weather = 'rain';
      this.log('雾雨穿过松林，气温开始下降', 'weather');
    } else if (cycle > 0.84 && this.data.weather === 'rain') {
      this.data.weather = 'clear';
      this.log('云层散开，风声渐弱', 'weather');
    }
  }

  checkQuest() {
    const d = this.data;
    const stages = [
      () => d.gathered.wood >= 5 && d.gathered.stone >= 4 && d.gathered.fiber >= 3,
      () => d.tools.axe,
      () => d.tools.pick,
      () => d.buildings.campfire > 0,
      () => d.buildings.workshop > 0,
      () => d.workers.length > 0,
      () => d.produced >= 2,
      () => d.earned >= 30,
      () => d.buildings.house > 0 && d.earned >= 60 && d.workers.length > 0,
    ];
    while (d.questStage < stages.length && stages[d.questStage]()) {
      d.questStage += 1;
      const reward = [4, 3, 3, 5, 8, 0, 5, 0, 0][d.questStage - 1];
      d.resources.coin += reward;
      if (reward) d.earned += reward;
      this.log(`营地里程碑完成：${this.questTitle()}`, 'quest');
      this.emit('quest', { stage: d.questStage });
      this.save();
    }
  }

  questTitle() {
    return [
      '采集基础材料', '制作一把石斧', '制作一把石镐', '点燃第一堆篝火', '建造生产工坊', '招募第一位伙伴',
      '加工第一批木板', '通过贸易积累资金', '建立木屋与稳定产业',
    ][this.data.questStage] || '边境新生活';
  }

  questDescription() {
    const d = this.data;
    return [
      `木材 ${d.gathered.wood}/5 · 石料 ${d.gathered.stone}/4 · 纤维 ${d.gathered.fiber}/3`,
      '在制作面板制作石斧（木材3、石料2、纤维2）',
      '在制作面板制作石镐（木材3、石料3、纤维2）',
      '携带木材5、石料4，在建造面板放置篝火',
      '携带木材10、石料6、纤维2，在建造面板放置工坊',
      '在团队面板招募伙伴（24铜币）',
      '将伙伴设为加工，工坊会把2木材转化为2木板',
      '在市场出售资源，累计获得30铜币（任务奖励计入）',
      '建造木屋，累计获得60铜币并保留至少一位伙伴',
    ][this.data.questStage] || '你已在这片未知边境建立自己的新生活。世界仍等待探索。';
  }

  snapshot() {
    return JSON.parse(JSON.stringify(this.data));
  }
}
