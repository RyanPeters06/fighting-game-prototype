import { ServiceKey } from '@/core/GameContext';
import type { CombatActor, FighterInstanceId, Side } from '@/types';

export const BATTLE_REGISTRY = new ServiceKey<BattleRegistry>('BattleRegistry');

/**
 * The set of fighters currently in the arena, and which one each side has out.
 *
 * This is the seam between the scene (which *creates* sprites) and the systems
 * (which *reason about* them). `GameScene` populates the registry once at
 * battle start; from then on every system queries it and none of them ever
 * touch a Scene. Clearing the registry is also the whole teardown story for a
 * battle's gameplay state.
 */
export class BattleRegistry {
  private readonly bySide = new Map<Side, CombatActor[]>();
  private readonly byId = new Map<FighterInstanceId, CombatActor>();
  private readonly deployedIndex = new Map<Side, number>();

  /** Replace one side's roster. Order defines slot indices. */
  setTeam(side: Side, actors: readonly CombatActor[]): void {
    this.bySide.set(side, [...actors]);
    for (const actor of actors) this.byId.set(actor.instanceId, actor);
    this.deployedIndex.set(side, 0);
  }

  /** Every fighter on a side, benched included. */
  getTeam(side: Side): readonly CombatActor[] {
    return this.bySide.get(side) ?? [];
  }

  /** Every fighter in the arena. */
  getAll(): readonly CombatActor[] {
    return [...this.bySide.values()].flat();
  }

  /** Only the two fighters actually on the field. */
  getDeployed(): CombatActor[] {
    const result: CombatActor[] = [];
    for (const side of this.bySide.keys()) {
      const actor = this.getActive(side);
      if (actor) result.push(actor);
    }
    return result;
  }

  /** The fighter a side currently has deployed, if any. */
  getActive(side: Side): CombatActor | undefined {
    const index = this.deployedIndex.get(side);
    if (index === undefined) return undefined;
    return this.bySide.get(side)?.[index];
  }

  /** Index of the deployed slot for a side. */
  getActiveIndex(side: Side): number {
    return this.deployedIndex.get(side) ?? 0;
  }

  /** Record which slot a side has deployed. Does not move sprites. */
  setActiveIndex(side: Side, index: number): void {
    this.deployedIndex.set(side, index);
  }

  /** Look a fighter up by its instance id. */
  get(id: FighterInstanceId): CombatActor | undefined {
    return this.byId.get(id);
  }

  /** The opposing side's deployed fighter — the AI's and combat's main query. */
  getOpponentOf(actor: CombatActor): CombatActor | undefined {
    return this.getActive(actor.side === 'player' ? 'opponent' : 'player');
  }

  /** True when every member of a side is KO'd. */
  isTeamWiped(side: Side): boolean {
    const team = this.getTeam(side);
    return team.length > 0 && team.every((actor) => actor.health <= 0);
  }

  /** Slot index of the next living member, or -1 if the side is wiped. */
  findNextLiving(side: Side, excludeIndex: number): number {
    const team = this.getTeam(side);
    for (let offset = 1; offset <= team.length; offset += 1) {
      const index = (excludeIndex + offset) % team.length;
      const candidate = team[index];
      if (candidate && candidate.health > 0) return index;
    }
    return -1;
  }

  clear(): void {
    this.bySide.clear();
    this.byId.clear();
    this.deployedIndex.clear();
  }
}
