import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';

/** The logical actions the game understands, decoupled from physical keys. */
export type GameAction =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'jump'
  | 'attack'
  | 'signature'
  | 'dodge'
  | 'swapNext'
  | 'swapSlot1'
  | 'swapSlot2'
  | 'swapSlot3'
  | 'pause';

/** Default bindings. Several physical keys may map to one action. */
export const DEFAULT_BINDINGS: Readonly<Record<string, GameAction>> = {
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  Space: 'jump',
  KeyJ: 'attack',
  KeyK: 'signature',
  KeyL: 'dodge',
  ShiftLeft: 'dodge',
  KeyQ: 'swapNext',
  Digit1: 'swapSlot1',
  Digit2: 'swapSlot2',
  Digit3: 'swapSlot3',
  Escape: 'pause',
  KeyP: 'pause',
};

/** Per-frame view of the controls. */
export interface InputSnapshot {
  /** True for the whole time the action is held. */
  isDown(action: GameAction): boolean;
  /** True only on the frame the action went from up to down. */
  wasPressed(action: GameAction): boolean;
  /** Consume a press so it cannot be read twice in one frame. */
  consume(action: GameAction): void;
}

export const INPUT_SERVICE = new ServiceKey<InputSystem>('InputSystem');

/**
 * Keyboard input, sampled straight from the DOM.
 *
 * Reading `window` events rather than Phaser's keyboard plugin is deliberate:
 * input must keep working identically whether the Phaser canvas or the React
 * overlay has focus, and it removes the last reason for this system to know a
 * Scene exists.
 *
 * Edge detection is explicit — `wasPressed` is true for exactly one *logical
 * frame*, not one browser event — because the fixed-step combat loop may run
 * zero, one, or several times per rendered frame and a dropped attack input
 * would be immediately obvious to the player.
 */
export class InputSystem implements System, InputSnapshot {
  readonly id = 'InputSystem';

  private readonly heldKeys = new Set<string>();
  private readonly heldActions = new Set<GameAction>();
  private readonly pressedActions = new Set<GameAction>();
  /** Presses that arrived since the last fixed step, awaiting promotion. */
  private readonly queuedPresses = new Set<GameAction>();

  private bindings: Readonly<Record<string, GameAction>> = DEFAULT_BINDINGS;
  private isEnabled = true;

  init(_context: GameContext): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.heldKeys.clear();
    this.heldActions.clear();
  }

  /** Replace the key map. Persisted by `SaveSystem` once rebinding lands. */
  setBindings(bindings: Readonly<Record<string, GameAction>>): void {
    this.bindings = bindings;
  }

  /** Ignore input entirely, e.g. during a cinematic intro. */
  setEnabled(enabled: boolean): void {
    this.isEnabled = enabled;
    if (!enabled) this.clearAll();
  }

  isDown(action: GameAction): boolean {
    return this.isEnabled && this.heldActions.has(action);
  }

  wasPressed(action: GameAction): boolean {
    return this.isEnabled && this.pressedActions.has(action);
  }

  consume(action: GameAction): void {
    this.pressedActions.delete(action);
  }

  /**
   * Promote queued presses into this frame's edge set. Called once at the top
   * of each fixed step by `BattleDirector`.
   */
  beginFrame(): void {
    this.pressedActions.clear();
    for (const action of this.queuedPresses) this.pressedActions.add(action);
    this.queuedPresses.clear();
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const action = this.bindings[event.code];
    if (!action) return;

    // Stop Space and the arrows from scrolling the page mid-fight.
    event.preventDefault();

    if (this.heldKeys.has(event.code)) return; // Ignore auto-repeat.
    this.heldKeys.add(event.code);
    this.heldActions.add(action);
    this.queuedPresses.add(action);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const action = this.bindings[event.code];
    if (!action) return;
    this.heldKeys.delete(event.code);

    // An action stays held while *any* key bound to it is still down.
    const stillHeld = Object.entries(this.bindings).some(
      ([code, boundAction]) => boundAction === action && this.heldKeys.has(code),
    );
    if (!stillHeld) this.heldActions.delete(action);
  };

  /** Losing focus mid-input would otherwise leave a key stuck down forever. */
  private readonly onBlur = (): void => {
    this.clearAll();
  };

  private clearAll(): void {
    this.heldKeys.clear();
    this.heldActions.clear();
    this.pressedActions.clear();
    this.queuedPresses.clear();
  }
}
