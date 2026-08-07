import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';
import type { GameStore } from '@/core/GameStore';
import type { ElementId, ItemStack, WeaponId } from '@/types';

export const INVENTORY_SERVICE = new ServiceKey<InventorySystem>('InventorySystem');

/** What an item does when used. Kept as a tagged union so it stays exhaustive. */
export type ItemEffect =
  | { readonly kind: 'heal'; readonly amount: number }
  | { readonly kind: 'buffPower'; readonly multiplier: number; readonly durationFrames: number }
  | { readonly kind: 'refreshSignature' }
  | { readonly kind: 'weapon'; readonly weaponId: WeaponId };

/** A definable item. Content, not logic. */
export interface ItemDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly effect: ItemEffect;
  readonly element?: ElementId;
  readonly maxStack: number;
}

/** The starting item catalogue. */
export const ITEMS: Readonly<Record<string, ItemDefinition>> = {
  'potion.small': {
    id: 'potion.small',
    name: 'Field Tonic',
    description: 'Restores 30 health to the deployed monster.',
    effect: { kind: 'heal', amount: 30 },
    maxStack: 9,
  },
  'charm.power': {
    id: 'charm.power',
    name: 'Ember Charm',
    description: 'Raises damage by 25% for eight seconds.',
    effect: { kind: 'buffPower', multiplier: 1.25, durationFrames: 480 },
    element: 'ember',
    maxStack: 5,
  },
  'core.signature': {
    id: 'core.signature',
    name: 'Link Core',
    description: 'Instantly refreshes the signature cooldown.',
    effect: { kind: 'refreshSignature' },
    maxStack: 3,
  },
  'weapon.sword': {
    id: 'weapon.sword',
    name: 'Sword',
    description: 'A fast, low-commitment blade. Equippable by any monster.',
    effect: { kind: 'weapon', weaponId: 'sword' },
    maxStack: 1,
  },
  'weapon.scythe': {
    id: 'weapon.scythe',
    name: 'Scythe',
    description: 'Slow, wide and heavy. Equippable by any monster.',
    effect: { kind: 'weapon', weaponId: 'scythe' },
    maxStack: 1,
  },
};

/**
 * Item ownership and stacking.
 *
 * Not consumed by the arena prototype — items are not yet usable mid-fight —
 * but the storage model, stacking rules and effect union are real, so the
 * battle-time hookup is a matter of calling {@link consume} from a HUD button
 * rather than designing this from scratch later.
 */
export class InventorySystem implements System {
  readonly id = 'InventorySystem';

  private store!: GameStore;

  init(context: GameContext): void {
    this.store = context.store;
  }

  /** Look up a definition. Returns `undefined` for unknown ids. */
  getDefinition(itemId: string): ItemDefinition | undefined {
    return ITEMS[itemId];
  }

  /** Current quantity held. */
  getQuantity(itemId: string): number {
    return this.store.getState().inventory.find((stack) => stack.itemId === itemId)?.quantity ?? 0;
  }

  /**
   * Add items, respecting `maxStack`. Returns the number actually added, which
   * may be fewer than requested when the stack is already near its cap.
   */
  add(itemId: string, quantity = 1): number {
    const definition = ITEMS[itemId];
    if (!definition || quantity <= 0) return 0;

    const current = this.getQuantity(itemId);
    const added = Math.min(quantity, definition.maxStack - current);
    if (added <= 0) return 0;

    this.writeStack(itemId, current + added);
    return added;
  }

  /** Remove items. Returns true only if the full quantity was available. */
  remove(itemId: string, quantity = 1): boolean {
    const current = this.getQuantity(itemId);
    if (current < quantity) return false;
    this.writeStack(itemId, current - quantity);
    return true;
  }

  /**
   * Spend one item and hand back its effect for the caller to apply.
   *
   * Deliberately does *not* apply the effect itself — that would require this
   * system to know about fighters and cooldowns, which would couple inventory
   * to combat. The caller has the fighter; it should do the applying.
   */
  consume(itemId: string): ItemEffect | null {
    const definition = ITEMS[itemId];
    if (!definition) return null;
    if (!this.remove(itemId, 1)) return null;
    return definition.effect;
  }

  /** Give the player a small starting kit. Called once on a new save. */
  grantStarterKit(): void {
    this.add('potion.small', 3);
    this.add('charm.power', 1);
    this.add('weapon.sword', 1);
    this.add('weapon.scythe', 1);
  }

  private writeStack(itemId: string, quantity: number): void {
    const inventory = this.store.getState().inventory;
    const next: ItemStack[] = inventory.filter((stack) => stack.itemId !== itemId);
    if (quantity > 0) next.push({ itemId, quantity });
    next.sort((a, b) => a.itemId.localeCompare(b.itemId));
    this.store.setInventory(next);
  }
}
