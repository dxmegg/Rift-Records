// What a finished item says about the build. Ids are base ids; baseItemId folds the per-mode
// copies (Arena, Mayhem, Swarm) onto them. Checked against the Data Dragon item list of 16.24.

// Guardian Angel, Maw of Malmortius and Death's Dance are bought for one enemy, not to tank
export const SITUATIONAL_ITEMS = new Set([3026, 3156, 6333]);

// Tank items: the frontline test and the Tank kind of the build subclass. Fimbulwinter (3121) is
// Winter's Approach after it transforms.
export const TANK_ITEMS = new Set(
  [
    2501, 2502, 2504, 3001, 3026, 3053, 3065, 3068, 3071, 3073, 3075, 3078, 3083, 3084, 3110, 3119,
    3121, 3143, 3156, 3161, 3748, 4401, 6333, 6610, 6631, 6632, 6662, 6665,
  ].filter((id) => !SITUATIONAL_ITEMS.has(id)),
);

// 3095 and 223095 are both Stormrazor: 22 is Arena and Mayhem, 32 and 77 are other modes
const MODE_COPY_PREFIXES = new Set([22, 32, 77]);

export function baseItemId(id: number): number {
  return id >= 10000 && MODE_COPY_PREFIXES.has(Math.floor(id / 10000)) ? id % 10000 : id;
}

export type ItemKind =
  | "Healer"
  | "Crit"
  | "Lethality"
  | "On-Hit"
  | "Bruiser"
  | "Battlemage"
  | "Caster"
  | "Tank";

// One kind per item. Bruiser items that are also in TANK_ITEMS stay Bruiser here; the rest of
// TANK_ITEMS is Tank. Transformed items (Seraph's Embrace) sit next to their base.
export const ITEM_KINDS: Record<Exclude<ItemKind, "Tank">, readonly number[]> = {
  Healer: [2065, 3107, 3222, 3504, 4016, 6616, 6617, 6620, 6621],
  Crit: [
    2512, 2523, 3031, 3032, 3033, 3036, 3039, 3046, 3085, 3094, 3095, 3131, 3508, 6671, 6673, 6675,
    6676,
  ],
  Lethality: [2520, 3142, 3179, 3814, 4004, 6691, 6693, 6695, 6696, 6697, 6698, 6699, 6701],
  "On-Hit": [3091, 3115, 3124, 3153, 3302, 6672],
  Bruiser: [
    2517, 3053, 3071, 3073, 3074, 3078, 3156, 3161, 3181, 3748, 6035, 6333, 6609, 6610, 6630, 6631,
    6632, 6692,
  ],
  Battlemage: [3116, 3128, 4629, 4633, 4637, 6653, 6657],
  // AP items. Manamune and Muramana are AD items bought by every kind of champion, so they say
  // nothing about the build and stay out of every kind.
  Caster: [
    2503, 2522, 3003, 3040, 3089, 3100, 3102, 3118, 3135, 3137, 3146, 3152, 3157, 3165, 4005, 4010,
    4013, 4015, 4628, 4636, 4644, 4645, 4646, 6655, 6656, 8010,
  ],
};

const KIND_OF = new Map<number, ItemKind>();
for (const [kind, ids] of Object.entries(ITEM_KINDS) as [ItemKind, readonly number[]][]) {
  for (const id of ids) KIND_OF.set(id, kind);
}
for (const id of TANK_ITEMS) if (!KIND_OF.has(id)) KIND_OF.set(id, "Tank");

export const itemKind = (id: number): ItemKind | undefined => KIND_OF.get(baseItemId(id));

export const isTankItem = (id: number) => TANK_ITEMS.has(baseItemId(id));
