import './fonts.css';
import './style.css';
import { initPhysics } from './core/physics.js';
import { Stage } from './render/stage.js';
import { GameAudio } from './audio/audio.js';
import { UI } from './ui/ui.js';
import { Game } from './game/game.js';
import { Controls } from './input/controls.js';

async function boot() {
  const text = document.getElementById('loading-text');
  try {
    await initPhysics();
    const canvas = document.getElementById('stage');
    const stage = new Stage(canvas);
    stage.setQuality(Stage.defaultQuality());
    const audio = new GameAudio();
    const ui = new UI();
    const game = new Game(stage, audio, ui);
    const controls = new Controls(canvas, game);
    game.controls = controls;
    ui.bind(game, stage, audio);
    ui.showMenu();
    document.getElementById('loading').classList.add('done');
    // Handy for debugging and automated play-testing.
    window.__game = game;
  } catch (err) {
    console.error(err);
    text.textContent = 'This browser could not start the 3D table. WebGL 2 and WebAssembly are required.';
  }
}

boot();
