import { Game } from './core/game.js';

const fatal = (error) => {
  console.error(error);
  document.querySelector('#loading-screen')?.classList.add('hidden');
  document.querySelector('#fatal-screen')?.classList.remove('hidden');
  document.querySelector('#fatal-message').textContent = `请确认浏览器支持 WebGL2，并启用硬件加速。${error?.message || error}`;
};

try {
  window.game = new Game();
} catch (error) {
  fatal(error);
}
