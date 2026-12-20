import './style.css';
import { RotorRescueGame } from './game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Missing #game-canvas element');
}

new RotorRescueGame(canvas);
