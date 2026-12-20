import * as THREE from 'three';

export type QualityLevel = 'low' | 'med' | 'high';

export type FacingMode = 'left' | 'front' | 'right';

export type GameState =
  | 'title'
  | 'playing'
  | 'paused'
  | 'level_cleared'
  | 'game_over'
  | 'victory';

export type BiomeId = 'desert' | 'snow' | 'night_city' | 'jungle';

export type EnemyType = 'tank' | 'jeep' | 'jet' | 'drone';

export interface LevelConfig {
  id: BiomeId;
  index: number;
  name: string;
  subtitle: string;
  worldWidth: number;
  baseX: number;
  compoundXs: number[];
  hostagesPerCompound: number[];
  enemyTypes: EnemyType[];
  maxTanks: number;
  maxJeeps: number;
  jetInterval: number;
  droneInterval: number;
  skyTopDay: string;
  skyHorizonDay: string;
  skyTopDusk: string;
  skyHorizonDusk: string;
  fogColorDay: string;
  fogColorDusk: string;
  sunColorDay: string;
  sunColorDusk: string;
  groundColor: string;
  groundAccent: string;
  downwashColor: string;
  waterLevel?: number;
  isNight: boolean;
  weather: 'none' | 'snow' | 'rain';
  gradeTint: [number, number, number];
  gradeSaturation: number;
  gradeContrast: number;
}

export interface InputState {
  moveX: number; // -1..1
  moveY: number; // -1..1
  fire: boolean;
  rotateLeftJustPressed: boolean;
  rotateRightJustPressed: boolean;
  pauseJustPressed: boolean;
}

export interface GameStats {
  levelIndex: number;
  lives: number;
  aboard: number;
  capacity: number;
  saved: number;
  lost: number;
  killed: number;
  totalHostages: number;
  hull: number;
  maxHull: number;
  facing: FacingMode;
  fps: number;
  timeElapsed: number;
}

export interface QualityPreset {
  pixelRatioCap: number;
  shadows: boolean;
  shadowMapSize: number;
  useComposer: boolean;
  useBloom: boolean;
  useDof: boolean;
  outlines: boolean;
  particleScale: number;
  weatherCount: number;
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  low: {
    pixelRatioCap: 1.0,
    shadows: false,
    shadowMapSize: 512,
    useComposer: false,
    useBloom: false,
    useDof: false,
    outlines: false,
    particleScale: 0.45,
    weatherCount: 90,
  },
  med: {
    pixelRatioCap: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    useComposer: true,
    useBloom: true,
    useDof: false,
    outlines: true,
    particleScale: 0.75,
    weatherCount: 200,
  },
  high: {
    pixelRatioCap: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    useComposer: true,
    useBloom: true,
    useDof: true,
    outlines: true,
    particleScale: 1.0,
    weatherCount: 340,
  },
};

export interface Projectile {
  mesh: THREE.Object3D;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  fromPlayer: boolean;
  kind: 'bullet' | 'shell' | 'flak' | 'missile';
  damage: number;
  life: number;
  gravity: number;
  smokeTimer: number;
}

export const WORLD_GROUND_Y = 0;
export const WORLD_CEILING_Y = 26;
export const HELI_CAPACITY = 16;
export const HELI_STARTING_LIVES = 3;
