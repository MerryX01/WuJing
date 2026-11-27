import { RESOURCES, RECIPES, JOBS } from '../core/state.js';

const $ = (selector) => document.querySelector(selector);
const icon = (name) => ({ wood: '木', stone: '石', fiber: '纤', berry: '果', meat: '肉', hide: '皮', plank: '板', water: '水', coin: '币', axe: '斧', pick: '镐', campfire: '火', workshop: '工', house: '屋' })[name] || '物';
const resourceName = (name) => RESOURCES[name]?.name || name;

export class UI {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.panel = null;
    this.lastPanelUpdate = 0;
    this.bind();
    this.update(this.callbacks.getState(), {});
  }

  bind() {
    $('#start-btn').addEventListener('click', () => this.callbacks.start(true));
    $('#continue-btn').addEventListener('click', () => this.callbacks.start(false));
    $('#pause-btn').addEventListener('click', () => this.callbacks.pause());
    $('#resume-btn').addEventListener('click', () => this.callbacks.resume());
    $('#save-btn').addEventListener('click', () => this.callbacks.save());
    $('#menu-btn').addEventListener('click', () => this.callbacks.menu());
    $('#restart-btn').addEventListener('click', () => this.callbacks.restart());
    $('#map-btn').addEventListener('click', () => this.openPanel('map'));
    $('#panel-close').addEventListener('click', () => this.closePanel());
    document.querySelectorAll('[data-panel]').forEach((button) => button.addEventListener('click', () => this.openPanel(button.dataset.panel)));
    document.querySelectorAll('[data-hotbar]').forEach((button) => button.addEventListener('click', () => this.useHotbar(Number(button.dataset.hotbar))));
    $('#panel-content').addEventListener('change', (event) => {
      const select = event.target.closest('select[data-action="assign"]');
      if (!select) return;
      this.callbacks.action('assign', { id: select.dataset.id, resource: select.value });
    });
    $('#panel-content').addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button || button.disabled) return;
      const { action, id, resource } = button.dataset;
      this.callbacks.action(action, { id, resource, amount: Number(button.dataset.amount || 1) });
    });
  }

  useHotbar(slot) {
    if (slot === 1) this.callbacks.action('eat');
    if (slot === 2) this.callbacks.action('water');
    if (slot === 3) this.openPanel('craft');
    document.querySelectorAll('.hotbar-slot').forEach((button) => button.classList.toggle('selected', Number(button.dataset.hotbar) === slot));
  }

  showMenu(show) {
    $('#main-menu').classList.toggle('visible', show);
    $('#main-menu').classList.toggle('hidden', !show);
    $('#hud').classList.toggle('hidden', show);
    this.closePanel(false);
  }

  setLoading(show, text = '') {
    $('#loading-screen').classList.toggle('hidden', !show);
    if (text) $('#loading-text').textContent = text;
  }

  fatal(message) {
    this.setLoading(false);
    $('#fatal-message').textContent = message;
    $('#fatal-screen').classList.remove('hidden');
  }

  openPanel(type) {
    if ($('#hud').classList.contains('hidden')) return;
    this.panel = type;
    $('#panel').classList.remove('hidden');
    this.callbacks.panelOpen?.(type);
    this.renderPanel();
  }

  closePanel(refresh = true) {
    const hadPanel = this.panel !== null;
    this.panel = null;
    $('#panel').classList.add('hidden');
    $('#panel-content').innerHTML = '';
    if (hadPanel && refresh) this.callbacks.panelClose?.();
  }

  setPaused(paused) {
    $('#pause-screen').classList.toggle('hidden', !paused);
  }

  showDeath(summary) {
    $('#death-summary').textContent = summary;
    $('#death-screen').classList.remove('hidden');
  }

  toast(title, detail = '', type = 'info') {
    const element = document.createElement('div');
    element.className = `toast ${type}`;
    const strong = document.createElement('strong');
    strong.textContent = title;
    element.append(strong);
    if (detail) {
      const span = document.createElement('span');
      span.textContent = detail;
      element.append(span);
    }
    $('#toast-stack').append(element);
    while ($('#toast-stack').children.length > 4) $('#toast-stack').firstElementChild.remove();
    setTimeout(() => {
      element.style.opacity = '0';
      element.style.transform = 'translateX(15px)';
      element.style.transition = '.3s';
      setTimeout(() => element.remove(), 320);
    }, 3200);
  }

  subtitle(text, duration = 2500) {
    $('#subtitles').textContent = text;
    clearTimeout(this.subtitleTimer);
    this.subtitleTimer = setTimeout(() => { $('#subtitles').textContent = ''; }, duration);
  }

  damage() {
    $('#damage-flash').style.opacity = '1';
    setTimeout(() => { $('#damage-flash').style.opacity = '0'; }, 130);
  }

  update(data, world) {
    const stats = ['health', 'hunger', 'thirst', 'warmth'];
    for (const stat of stats) {
      $(`#${stat}-bar`).style.width = `${Math.max(0, data[stat])}%`;
      $(`#${stat}-value`).textContent = Math.ceil(data[stat]);
      $(`[data-stat="${stat}"]`).classList.toggle('critical', data[stat] < 20);
    }
    $('#day-label').textContent = `第 ${data.day} 天`;
    const hours = Math.floor(data.clock / 60).toString().padStart(2, '0');
    const minutes = Math.floor(data.clock % 60).toString().padStart(2, '0');
    $('#clock-label').textContent = `${hours}:${minutes}`;
    const weather = data.weather === 'rain' ? '雾雨' : '晴朗';
    $('#weather-label').textContent = weather;
    $('#weather-icon').classList.toggle('rain', data.weather === 'rain');
    $('#berry-count').textContent = data.resources.berry;
    $('#water-count').textContent = data.resources.water;
    $('#tool-state').textContent = data.tools.axe && data.tools.pick ? '斧 / 镐' : data.tools.axe ? '石斧' : data.tools.pick ? '石镐' : '未制作';
    $('#quest-count').textContent = `${String(Math.min(data.questStage + 1, 9)).padStart(2, '0')} / 09`;
    $('#quest-title').textContent = data.questTitle;
    $('#quest-description').textContent = data.questDescription;
    $('#quest-progress-bar').style.width = `${(data.questStage / 9) * 100}%`;
    $('#location-name').textContent = world.location || '河湾营地';
    if (world.interaction) {
      $('#interaction-prompt').classList.remove('hidden');
      $('#interaction-name').textContent = world.interaction.name;
      $('#interaction-detail').textContent = world.interaction.detail || '';
    } else {
      $('#interaction-prompt').classList.add('hidden');
    }
    if (world.player) {
      $('#compass-needle').style.transform = `translateX(${Math.sin(world.heading || 0) * 88}px) rotate(${world.heading || 0}rad)`;
      this.drawMinimap(data, world);
    }
    if (this.panel && performance.now() - this.lastPanelUpdate > 300) {
      this.lastPanelUpdate = performance.now();
      this.renderPanel();
    }
  }

  drawMinimap(data, world) {
    const canvas = $('#minimap');
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const center = size / 2;
    const scale = 1.25;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(center, center, center - 3, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#172824';
    ctx.fillRect(0, 0, size, size);
    ctx.translate(center, center);
    ctx.rotate(-(world.heading || 0));
    const transform = (x, z) => [(x - world.player.x) * scale, (z - world.player.z) * scale];
    ctx.fillStyle = '#365f5b';
    ctx.beginPath();
    ctx.moveTo(...transform(-55, -8));
    ctx.bezierCurveTo(...transform(-26, -2), ...transform(-8, -20), ...transform(30, -9));
    ctx.lineTo(...transform(45, -16));
    ctx.bezierCurveTo(...transform(18, -3), ...transform(4, 13), ...transform(-25, 9));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(145,183,163,.13)';
    ctx.lineWidth = 1;
    for (let i = -1; i <= 5; i++) {
      ctx.beginPath();
      ctx.arc(...transform(0, 0), 12 + i * 10, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const marker of world.markers || []) {
      const [x, y] = transform(marker.x, marker.z);
      if (Math.abs(x) > 100 || Math.abs(y) > 100) continue;
      ctx.fillStyle = marker.color;
      ctx.beginPath();
      ctx.arc(x, y, marker.important ? 3.5 : 2, 0, Math.PI * 2);
      ctx.fill();
      if (marker.important) {
        ctx.strokeStyle = marker.color;
        ctx.globalAlpha = .4;
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
    ctx.fillStyle = '#f0d69b';
    ctx.beginPath();
    ctx.moveTo(center, center - 7);
    ctx.lineTo(center - 4, center + 5);
    ctx.lineTo(center, center + 2);
    ctx.lineTo(center + 4, center + 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(226,210,168,.25)';
    ctx.beginPath();
    ctx.arc(center, center, center - 7, 0, Math.PI * 2);
    ctx.stroke();
  }

  renderPanel() {
    if (!this.panel) return;
    const data = this.callbacks.getState();
    const content = $('#panel-content');
    const config = {
      craft: ['CRAFTING / 制作', '制作', '每一件工具，都是迈向独立生活的第一步。'],
      build: ['SETTLEMENT / 建造', '建造', '选择蓝图，在营地附近寻找合适的位置。'],
      inventory: ['POSSESSIONS / 行囊', '行囊', '你拥有的一切，都来自这双手。'],
      team: ['COMPANIONS / 团队', '伙伴', '一个人活下去，一群人建立生活。'],
      market: ['RIVER MARKET / 河湾市场', '贸易', '价格透明，现钱现货。商人不接受赊账。'],
      map: ['REGION 01 / 区域图', '海湾边境', '地图只记录你亲眼见过的地方。'],
      help: ['FIELD MANUAL / 手册', '生存手册', '保持温暖、进食、饮水，然后创造你的未来。'],
    }[this.panel] || ['CAMP / 营地', '营地', ''];
    $('#panel-kicker').textContent = config[0];
    $('#panel-title').textContent = config[1];
    $('#panel-subtitle').textContent = config[2];
    if (this.panel === 'craft') content.innerHTML = this.craftPanel(data);
    if (this.panel === 'build') content.innerHTML = this.buildPanel(data);
    if (this.panel === 'inventory') content.innerHTML = this.inventoryPanel(data);
    if (this.panel === 'team') content.innerHTML = this.teamPanel(data);
    if (this.panel === 'market') content.innerHTML = this.marketPanel(data);
    if (this.panel === 'map') content.innerHTML = this.mapPanel(data);
    if (this.panel === 'help') content.innerHTML = this.helpPanel(data);
  }

  costs(cost, data) {
    return `<div class="cost-list">${Object.entries(cost).map(([name, amount]) => `<span class="cost ${data.resources[name] < amount ? 'missing' : ''}">${resourceName(name)} ${data.resources[name]}/${amount}</span>`).join('')}</div>`;
  }

  craftPanel(data) {
    return RECIPES.map((recipe) => {
      const owned = (recipe.tool && data.tools[recipe.tool]) || (recipe.building && data.buildings[recipe.building] > 0);
      const disabled = owned || !Object.entries(recipe.cost).every(([name, amount]) => data.resources[name] >= amount);
      return `<article class="game-card"><div class="card-icon">${icon(recipe.tool || recipe.building)}</div><div><h3>${recipe.name}</h3><p>${recipe.description}</p>${this.costs(recipe.cost, data)}</div><button class="card-button" data-action="${recipe.building ? 'build-start' : 'craft'}" data-id="${recipe.id}" ${disabled ? 'disabled' : ''}>${owned ? '已拥有' : recipe.building ? '选择位置' : '制作'}</button></article>`;
    }).join('') + `<div class="panel-note">制作会立即消耗材料。石斧用于伐木，石镐用于采石；工坊可把 2 份木材加工为 2 份木板。</div>`;
  }

  buildPanel(data) {
    const recipes = RECIPES.filter((recipe) => recipe.building);
    return recipes.map((recipe) => {
      const count = data.buildings[recipe.building];
      const max = recipe.building === 'campfire' ? 3 : 2;
      const disabled = count >= max || !Object.entries(recipe.cost).every(([name, amount]) => data.resources[name] >= amount);
      return `<article class="game-card"><div class="card-icon">${icon(recipe.building)}</div><div><h3>${recipe.name} <small>${count}/${max}</small></h3><p>${recipe.description}</p>${this.costs(recipe.cost, data)}</div><button class="card-button" data-action="build-start" data-id="${recipe.building}" ${disabled ? 'disabled' : ''}>${count >= max ? '已达上限' : '放置'}</button></article>`;
    }).join('') + `<div class="panel-note">进入建造模式后移动鼠标选择位置，左键确认，右键或 Esc 取消。建筑不能重叠，也不能放在水面。</div>`;
  }

  inventoryPanel(data) {
    return `<div class="inventory-grid">${Object.entries(RESOURCES).map(([name, item]) => `<div class="inventory-item"><span class="glyph">${icon(name)}</span><b>${item.name}</b><span>${data.resources[name]}</span></div>`).join('')}</div><div class="card-grid"><article class="game-card"><div class="card-icon">斧</div><div><h3>工具</h3><p>石斧：${data.tools.axe ? '已制作' : '未制作'} · 石镐：${data.tools.pick ? '已制作' : '未制作'}</p></div><button class="card-button" data-action="open-craft">查看配方</button></article><article class="game-card"><div class="card-icon">火</div><div><h3>篝火烹饪</h3><p>消耗 1 生肉，恢复 45 饥饿与 12 生命。</p></div><button class="card-button" data-action="cook" ${!data.buildings.campfire || !data.resources.meat ? 'disabled' : ''}>烹饪</button></article></div><div class="panel-note">采集进度：木材 ${data.gathered.wood} · 石料 ${data.gathered.stone} · 纤维 ${data.gathered.fiber} · 野果 ${data.gathered.berry}<br />累计加工 ${data.produced} 木板 · 累计收入 ${data.earned} 铜币 · 击败 ${data.kills} 只雾兽</div>`;
  }

  teamPanel(data) {
    const workers = data.workers.map((worker) => `<article class="team-card"><div class="avatar">${worker.name[0]}</div><div><h3>${worker.name}</h3><p>${worker.job === 'worker' && !data.buildings.workshop ? '需要工坊才能工作' : worker.job === 'woodcutter' && !data.tools.axe ? '需要石斧才能工作' : this.jobDescription(worker.job)}</p></div><select class="job-select" data-action="assign" data-id="${worker.id}">${Object.entries(JOBS).map(([id, job]) => `<option value="${id}" ${worker.job === id ? 'selected' : ''}>${job.name}</option>`).join('')}</select></article>`).join('');
    return `${workers || '<div class="panel-note">营地还没有伙伴。先完成基础制作，再到市场赚取 24 铜币，就可以招募第一位同行者。</div>'}<article class="game-card"><div class="card-icon">人</div><div><h3>招募边境居民</h3><p>最多 3 人。提供食宿与工作，不收取额外工资。</p><div class="cost-list"><span class="cost ${data.resources.coin < 24 ? 'missing' : ''}">铜币 ${data.resources.coin}/24</span></div></div><button class="card-button" data-action="recruit" ${data.resources.coin < 24 || data.workers.length >= 3 ? 'disabled' : ''}>招募</button></article><div class="panel-note">伐木：每14秒产出2木材；采集：每14秒产出2纤维；加工：每14秒消耗2木材产出2木板；行商：每20秒产出6铜币。离开页面后不会离线结算。</div>`;
  }

  jobDescription(job) {
    return { idle: '正在营地休息', woodcutter: '前往林地伐木', gatherer: '在野外采集纤维', worker: '在工坊加工木板', trader: '前往市场出售营地盈余' }[job];
  }

  marketPanel(data) {
    const prices = { wood: 1, stone: 2, fiber: 1, plank: 4, hide: 7, berry: 2 };
    return `<div class="panel-note">你的铜币：<strong style="color:var(--gold-bright);font-size:18px">${data.resources.coin}</strong> · 累计贸易与任务收入 ${data.earned}</div>${Object.entries(prices).map(([name, price]) => `<article class="game-card"><div class="card-icon">${icon(name)}</div><div><h3>${resourceName(name)}</h3><p>持有 ${data.resources[name]} · 单价 ${price} 铜币</p></div><div><button class="card-button" data-action="sell" data-resource="${name}" data-amount="1" ${data.resources[name] < 1 ? 'disabled' : ''}>出售 1</button> <button class="card-button" data-action="sell" data-resource="${name}" data-amount="5" ${data.resources[name] < 1 ? 'disabled' : ''}>出售 5</button></div></article>`).join('')}`;
  }

  mapPanel(data) {
    return `<div class="card-grid"><article class="game-card"><div class="card-icon">营</div><div><h3>河湾营地</h3><p>出生点 · 篝火、市场与临时营地</p></div><span class="cost">已发现</span></article><article class="game-card"><div class="card-icon">林</div><div><h3>低语松林</h3><p>木材与纤维 · 建议携带石斧</p></div><span class="cost">${data.discovered.includes('低语松林') ? '已发现' : '靠近后揭示'}</span></article><article class="game-card"><div class="card-icon">岩</div><div><h3>灰岩坡</h3><p>石料与雾兽 · 建议携带石镐</p></div><span class="cost">${data.discovered.includes('灰岩坡') ? '已发现' : '靠近后揭示'}</span></article><article class="game-card"><div class="card-icon">河</div><div><h3>月溪</h3><p>可取水 · 雨雾时能见度降低</p></div><span class="cost">${data.discovered.includes('月溪') ? '已发现' : '靠近后揭示'}</span></article></div><div class="panel-note">当前版本为约 220 × 220 米的手工区域，不包含数学无限世界、多人同步、洞穴或跨区域服务器。远方山谷作为环境远景，不代表已开放内容。</div>`;
  }

  helpPanel() {
    const controls = [['W A S D', '移动'], ['Shift', '奔跑'], ['Space', '闪避'], ['鼠标移动', '旋转视角'], ['滚轮', '拉近 / 拉远'], ['E', '采集 / 交互'], ['鼠标左键', '攻击'], ['1 / 2', '吃野果 / 使用净水'], ['C', '制作'], ['B', '建造'], ['I', '行囊'], ['T', '团队'], ['M', '区域地图'], ['Esc', '暂停 / 关闭面板'], ['F5', '保存进度']];
    return `<div class="controls-grid">${controls.map(([key, action]) => `<div class="control-row"><span>${action}</span><kbd>${key}</kbd></div>`).join('')}</div><div class="panel-note" style="margin-top:20px">生存提示：夜晚与雾雨会降低体温；饥饿或口渴归零会持续损失生命。死亡不会删除营地、物品和伙伴，但会损失少量铜币。采集资源会在游戏内每日刷新。</div>`;
  }
}
