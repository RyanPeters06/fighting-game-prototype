import type { EventBus } from '@/core/EventBus';
import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';
import type { GameStore } from '@/core/GameStore';
import type { QuestSnapshot } from '@/types';

export const QUEST_SERVICE = new ServiceKey<QuestSystem>('QuestSystem');

/** What advances a quest. Extend the union to add a new trigger type. */
export type QuestTrigger =
  | { readonly kind: 'defeatMonsters'; readonly count: number }
  | { readonly kind: 'landCombo'; readonly hits: number }
  | { readonly kind: 'winMatches'; readonly count: number }
  | { readonly kind: 'collectSpecies'; readonly count: number };

/** A definable objective. */
export interface QuestDefinition {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly trigger: QuestTrigger;
  /** Shown once complete. */
  readonly rewardText: string;
}

/** The starting objectives. All are satisfiable within the arena prototype. */
export const QUESTS: readonly QuestDefinition[] = [
  {
    id: 'quest.firstBlood',
    title: 'First Link',
    description: 'Knock out an opposing monster.',
    trigger: { kind: 'defeatMonsters', count: 1 },
    rewardText: 'Link stability improved.',
  },
  {
    id: 'quest.combo',
    title: 'Chain Reaction',
    description: 'Land a four-hit combo.',
    trigger: { kind: 'landCombo', hits: 4 },
    rewardText: 'Combo routing understood.',
  },
  {
    id: 'quest.sweep',
    title: 'Clean Sweep',
    description: 'Win a match.',
    trigger: { kind: 'winMatches', count: 1 },
    rewardText: 'Arena rank unlocked.',
  },
];

/**
 * Objective tracking.
 *
 * Progress is derived from bus events rather than polled, which means a quest
 * can be added without any other system knowing it exists — the whole point of
 * routing gameplay through a typed event bus. Today the objectives are simple
 * battle goals; the same mechanism carries story quests once there is a world
 * to put them in.
 */
export class QuestSystem implements System {
  readonly id = 'QuestSystem';

  private store!: GameStore;
  private bus!: EventBus;
  private readonly progress = new Map<string, number>();

  init(context: GameContext): void {
    this.store = context.store;
    this.bus = context.bus;

    this.bus.on('combat:ko', ({ side }) => {
      if (side === 'opponent') this.advance('quest.firstBlood', 1);
    });

    this.bus.on('combat:combo-ended', ({ side, hits }) => {
      if (side !== 'player') return;
      const quest = QUESTS.find((entry) => entry.id === 'quest.combo');
      if (quest?.trigger.kind === 'landCombo' && hits >= quest.trigger.hits) {
        this.setProgress('quest.combo', quest.trigger.hits);
      }
    });

    this.bus.on('battle:ended', ({ winner }) => {
      if (winner === 'player') this.advance('quest.sweep', 1);
    });

    this.publish();
  }

  /** Reset all progress. Called by a new-game action. */
  reset(): void {
    this.progress.clear();
    this.publish();
  }

  /** Add to a quest's counter, clamped at its goal. */
  advance(questId: string, amount: number): void {
    this.setProgress(questId, (this.progress.get(questId) ?? 0) + amount);
  }

  /** Set a quest's counter directly. */
  setProgress(questId: string, value: number): void {
    const definition = QUESTS.find((quest) => quest.id === questId);
    if (!definition) return;

    const goal = goalOf(definition);
    const clamped = Math.min(goal, Math.max(0, value));
    const previous = this.progress.get(questId) ?? 0;
    if (clamped === previous) return;

    this.progress.set(questId, clamped);
    const isComplete = clamped >= goal;

    this.bus.emit('quest:updated', { id: questId, progress: clamped, isComplete });
    if (isComplete && previous < goal) {
      this.bus.emit('dialogue:show', {
        speaker: 'Objective',
        text: `${definition.title} — ${definition.rewardText}`,
        accent: 0xffd23f,
      });
    }
    this.publish();
  }

  /** True once every objective is done. */
  get allComplete(): boolean {
    return QUESTS.every((quest) => (this.progress.get(quest.id) ?? 0) >= goalOf(quest));
  }

  private publish(): void {
    const snapshots: QuestSnapshot[] = QUESTS.map((quest) => {
      const goal = goalOf(quest);
      const progress = this.progress.get(quest.id) ?? 0;
      return {
        id: quest.id,
        title: quest.title,
        description: quest.description,
        progress,
        goal,
        isComplete: progress >= goal,
      };
    });
    this.store.setQuests(snapshots);
  }
}

/** The target number for a quest, whatever its trigger shape. */
function goalOf(quest: QuestDefinition): number {
  switch (quest.trigger.kind) {
    case 'defeatMonsters':
      return quest.trigger.count;
    case 'landCombo':
      return quest.trigger.hits;
    case 'winMatches':
      return quest.trigger.count;
    case 'collectSpecies':
      return quest.trigger.count;
  }
}
