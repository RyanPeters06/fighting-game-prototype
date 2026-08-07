import Phaser from 'phaser';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { EventBus } from '@/core/EventBus';
import { GameContext } from '@/core/GameContext';
import { GameStore } from '@/core/GameStore';
import { BootScene } from '@/scenes/BootScene';
import { GameScene } from '@/scenes/GameScene';
import { MenuScene } from '@/scenes/MenuScene';
import { SCENE_KEYS, type SceneKey } from '@/scenes/sceneKeys';
import { AI_SERVICE, AISystem } from '@/systems/AISystem';
import { BATTLE_DIRECTOR, BattleDirector } from '@/systems/BattleDirector';
import { BATTLE_REGISTRY, BattleRegistry } from '@/systems/BattleRegistry';
import { AUDIO_SERVICE, AudioSystem } from '@/systems/AudioSystem';
import { COMBAT_SERVICE, CombatSystem } from '@/systems/CombatSystem';
import { DIALOGUE_SERVICE, DialogueSystem } from '@/systems/DialogueSystem';
import { INPUT_SERVICE, InputSystem } from '@/systems/InputSystem';
import { INVENTORY_SERVICE, InventorySystem } from '@/systems/InventorySystem';
import { MOVEMENT_SERVICE, MovementSystem } from '@/systems/MovementSystem';
import { WORLD_HEIGHT, WORLD_WIDTH } from '@/systems/physics';
import { QUEST_SERVICE, QuestSystem } from '@/systems/QuestSystem';
import { SAVE_SERVICE, SaveSystem } from '@/systems/SaveSystem';
import { TEAM_SERVICE, TeamSystem } from '@/systems/TeamSystem';
import { WORLD_SERVICE, WorldSystem } from '@/systems/WorldSystem';
import type { GamePhase } from '@/types';
import { App } from '@/ui/App';
import { GameContextProvider } from '@/ui/GameContextProvider';

import './ui/index.css';

/**
 * Application entry point.
 *
 * Responsible for exactly three things, in order:
 *
 * 1. Construct the store, the bus, and every system, and declare the order
 *    they tick in.
 * 2. Start Phaser with a scene list, handing it the context via the registry.
 * 3. Mount React as a sibling overlay.
 *
 * The two render trees never nest and never share a render loop. Phaser drives
 * itself at the display refresh rate; React re-renders only when a store slice
 * a component reads actually changes.
 */

// ---------------------------------------------------------------------------
// 1. Core + systems
// ---------------------------------------------------------------------------

const store = new GameStore();
const bus = new EventBus();
const context = new GameContext(store, bus);

/*
 * Registration order is the update order, and it is deliberate:
 *
 * - Input first, so every consumer sees the same frame's edges.
 * - The fixed-step gameplay systems (movement, combat, team, AI) are
 *   registered so `GameContext` owns their lifecycle, but they are *ticked* by
 *   `BattleDirector`, not by this loop — see that class for why.
 * - Presentation systems (dialogue, audio, save) last, so they react to the
 *   state the frame settled on.
 */
// `BattleRegistry` is a pure lookup service, not a ticking system, so it is
// provided rather than registered.
const battleRegistry = new BattleRegistry();
context.provide(BATTLE_REGISTRY, battleRegistry);

const worldSystem = context.registerSystem(new WorldSystem());
context.provide(WORLD_SERVICE, worldSystem);

const inputSystem = context.registerSystem(new InputSystem());
context.provide(INPUT_SERVICE, inputSystem);

const movementSystem = context.registerSystem(new MovementSystem());
context.provide(MOVEMENT_SERVICE, movementSystem);

const combatSystem = context.registerSystem(new CombatSystem());
context.provide(COMBAT_SERVICE, combatSystem);

const teamSystem = context.registerSystem(new TeamSystem());
context.provide(TEAM_SERVICE, teamSystem);

const aiSystem = context.registerSystem(new AISystem());
context.provide(AI_SERVICE, aiSystem);

const battleDirector = context.registerSystem(new BattleDirector());
context.provide(BATTLE_DIRECTOR, battleDirector);

const dialogueSystem = context.registerSystem(new DialogueSystem());
context.provide(DIALOGUE_SERVICE, dialogueSystem);

const questSystem = context.registerSystem(new QuestSystem());
context.provide(QUEST_SERVICE, questSystem);

const inventorySystem = context.registerSystem(new InventorySystem());
context.provide(INVENTORY_SERVICE, inventorySystem);

const audioSystem = context.registerSystem(new AudioSystem());
context.provide(AUDIO_SERVICE, audioSystem);

const saveSystem = context.registerSystem(new SaveSystem());
context.provide(SAVE_SERVICE, saveSystem);

context.init();

// ---------------------------------------------------------------------------
// 2. Phaser
// ---------------------------------------------------------------------------

const gameRoot = document.getElementById('game-root');
const uiRoot = document.getElementById('ui-root');
if (!gameRoot || !uiRoot) {
  throw new Error('index.html must provide #game-root and #ui-root.');
}

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: gameRoot,
  width: WORLD_WIDTH,
  height: WORLD_HEIGHT,
  backgroundColor: '#05060d',
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: {
      // Gravity is applied per-fighter on the fixed step by MovementSystem so
      // that jump height cannot depend on the display refresh rate.
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  scene: [BootScene, MenuScene, GameScene],
});

game.registry.set('context', context);

/**
 * Drive the system update loop from Phaser's, so gameplay and rendering share
 * a clock without React ever being part of it.
 */
game.events.on(Phaser.Core.Events.PRE_STEP, (_time: number, delta: number) => {
  context.update(delta);
});

// ---------------------------------------------------------------------------
// 3. Phase -> scene routing
// ---------------------------------------------------------------------------

/** Which scene should be running for a given phase. */
const PHASE_SCENES: Readonly<Record<GamePhase, SceneKey | null>> = {
  boot: null,
  title: SCENE_KEYS.MENU,
  trainerSelect: SCENE_KEYS.MENU,
  teamSelect: SCENE_KEYS.MENU,
  battleIntro: SCENE_KEYS.GAME,
  battle: SCENE_KEYS.GAME,
  result: SCENE_KEYS.GAME,
};

let currentSceneKey: SceneKey | null = null;

/**
 * Start the scene the phase calls for, stopping the previous one.
 *
 * Routing here rather than inside the scenes keeps scene lifetime a property
 * of application state: there is exactly one place that decides what is
 * running, and it is three lines long.
 */
store.subscribe((state) => {
  const target = PHASE_SCENES[state.phase];
  if (target === currentSceneKey) return;

  if (currentSceneKey && game.scene.isActive(currentSceneKey)) {
    game.scene.stop(currentSceneKey);
  }
  if (target) {
    game.scene.start(target);
  }
  currentSceneKey = target;
});

// ---------------------------------------------------------------------------
// 4. React overlay
// ---------------------------------------------------------------------------

createRoot(uiRoot).render(
  createElement(GameContextProvider, { context, children: createElement(App) }),
);

// Expose for debugging in the console. Harmless in production and invaluable
// while tuning combat — `__game.store.getState()` is a lot faster than a
// breakpoint.
declare global {
  interface Window {
    __game?: {
      store: GameStore;
      bus: EventBus;
      context: GameContext;
      phaser: Phaser.Game;
    };
  }
}
window.__game = { store, bus, context, phaser: game };

export { context, game, store, bus };
