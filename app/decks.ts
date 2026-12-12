import { stageEventCards, type ScenarioEventCard } from "./data";

export type DeckOptions = {
  rebuilt: boolean;
  minions: number;
  union: boolean;
  keptImps: [number, number];
  hires: [number, number];
  chefGone: boolean;
  // DB06: decide at the reshuffle, not when the board is first set up.
  sealsBroken: boolean | null;
};
export const initialDeck: DeckOptions = {
  rebuilt: false, minions: 0, union: true, keptImps: [0, 0], hires: [0, 0], chefGone: false, sealsBroken: null,
};
export function readDeck(value?: Partial<DeckOptions>): DeckOptions {
  const bounded = (n: unknown, limit: number) => typeof n === "number" && Number.isInteger(n) ? Math.min(limit,Math.max(0,n)) : 0;
  return {
    rebuilt: value?.rebuilt === true, chefGone: value?.chefGone === true,
    sealsBroken: typeof value?.sealsBroken === "boolean" ? value.sealsBroken : null,
    minions: bounded(value?.minions,4), union: value?.union !== false,
    keptImps: [bounded(value?.keptImps?.[0],2),bounded(value?.keptImps?.[1],2)],
    // The sealed pack does not disclose its size in the rulebook. The high
    // input guard protects rendering from a malformed backup, not a deck rule.
    hires: [bounded(value?.hires?.[0],4),bounded(value?.hires?.[1],999)],
  };
}

// Only list exceptions. Each entry is the entire scenario-card deck after the reshuffle.
const replacementDecks: Record<number, ScenarioEventCard[]> = {
  21: [], 24: [{label:"배신자",count:4}],
  27: [{label:"슬라임 관료",count:4}], 29: [{label:"해골",count:4}], 30: [],
  35: [{label:"해골 순찰",count:2}], 37: [], 38: [{label:"해골",count:4}],
  39: [],
};

// BB25 and DB03 change conditionally even if both initial lists happen to match.
export const supportsWaveSelection = (stageId: number) =>
  Object.hasOwn(replacementDecks, stageId) || stageId === 25 || stageId === 36;

export function deckCards(id: number, options: DeckOptions) {
  let cards = stageEventCards[id] ?? [];
  if (options.rebuilt) {
    cards = replacementDecks[id] ?? cards;
    if (id === 25) cards = cards.map((card, index) => ({ ...card, count: options.keptImps[index] }));
    if (id === 36 && options.chefGone) cards = [];
    if (id === 39 && options.sealsBroken === false) cards = [{label:"전설 발키리",count:4}];
  }
  if (id >= 34 && id <= 39) {
    cards = [...cards,
      {label:"수확", count: id === 39 ? 0 : 2 * options.minions},
      {label:"조합비", count: (id === 39 || options.union) ? 2 : 0},
    ];
    if (id === 39) cards.push({label:"유급 인턴",count:options.hires[0]}, {label:"슬라임 관료",count:options.hires[1]});
  }
  return cards.filter(card => card.count > 0);
}

export function eventSlots(cards: ScenarioEventCard[]) {
  return cards.flatMap(({label,count}) => Array.from({length:count}, (_,i) => label + "/" + i));
}

export function retainEvents(before: ScenarioEventCard[], after: ScenarioEventCard[], tokens: boolean[]) {
  const existing = new Map(eventSlots(before).map((key,index) => [key,tokens[index]]));
  return eventSlots(after).map(key => existing.get(key) ?? true);
}
