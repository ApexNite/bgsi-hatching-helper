export const RARITIES = ['common', 'unique', 'rare', 'epic', 'legendary', 'secret'] as const;
export type Rarity = (typeof RARITIES)[number];

export interface PetDef {
	id: string;
	name: string;
	rarity: Rarity;
	tags: string[];
}

export interface EggPetEntry {
	id: string;
	chance: number;
}

export interface InfinityEggDef {
	rarities: { rarity: Rarity; chance: number }[];
	rarityRules: string[];
}

export interface EggStateDef {
	id: string;
	name: string;
	gameName?: string;
	notes?: string;
	tags: string[];
	matchesEggId: boolean;
	pets: EggPetEntry[];
}

export interface EggDef {
	id: string;
	name: string;
	releaseDate?: string;
	disabled?: boolean;
	world?: string;
	tags: string[];
	poolStatCaps?: Record<string, number>;
	infinityPool?: string;
	pets: EggPetEntry[];
	infinity?: InfinityEggDef;
	states?: EggStateDef[];
}

export interface WorldDef {
	id: string;
	name: string;
}

export interface TagDef {
	id: string;
	description: string;
}

export interface EggSelector {
	ids?: string[];
	tags?: string[];
	worlds?: string[];
	slot?: string;
}
export type EggTarget = 'all' | EggSelector;

export interface PetSelector {
	ids?: string[];
	rarities?: Rarity[];
	tags?: string[];
	excludeTags?: string[];
	maxBaseChance?: number;
}

export interface Condition {
	sourcesActive?: string[];
	sourcesInactive?: string[];
	minLevels?: Record<string, string>;
	minCounts?: Record<string, number>;
	eggs?: EggSelector;
	pets?: PetSelector;
	eggContainsRarities?: Rarity[];
	weekdays?: number[];
	dates?: string[];
	anyOf?: Condition[];
}

export type ValueSpec =
	| number
	| { byLevel: Record<string, number> }
	| { perCount: number }
	| { lerp: { from: [number, number]; to: [number, number] } };

export interface EffectDef {
	stat: string;
	stage: string;
	eggs: EggTarget;
	pets?: PetSelector;
	value: ValueSpec;
	minLevel?: string;
	minCount?: number;
	option?: string;
	when?: Condition;
}

export interface SourceDef {
	id: string;
	name: string;
	category: string;
	notes?: string;
	automatic?: boolean;
	levels?: { id: string; name: string }[];
	noneLabel?: string;
	optionOrder?: 'ascending' | 'descending';
	options?: { id: string; name: string }[];
	count?: { max?: number; label: string };
	overrides?: string[];
	scales?: { source: string; factor: number }[];
	effects: EffectDef[];
}

export type StageOp = 'add' | 'multiply' | 'divide' | 'multiplyBySum' | 'divideBySum';

export interface StageDef {
	id: string;
	op: StageOp;
	initial?: number;
	applyIfGreaterThan?: number;
}

export interface StatDef {
	id: string;
	name: string;
	initial: number;
	scale?: number;
	stages: StageDef[];
}

export interface PoolRuleDef {
	id: string;
	name: string;
	stat: string;
	pets: PetSelector;
	cap?: number;
	applyIfGreaterThan?: number;
	redistributeTo?: PetSelector;
}

export interface VariantAvailabilityDef {
	id: string;
	name: string;
	notes?: string;
	when: Condition;
}

export interface VariantOverrideDef {
	id: string;
	name: string;
	pets: PetSelector;
	chance: number;
	ignoresRequires: boolean;
	notes?: string;
}

export interface VariantDef {
	id: string;
	name: string;
	chanceStat: string;
	baseByRarity?: Partial<Record<Rarity, number>>;
	eligible: 'all' | PetSelector;
	requires?: Condition;
	optIn?: boolean;
	availability?: VariantAvailabilityDef[];
	overrides?: VariantOverrideDef[];
}

export interface SlotDef {
	id: string;
	name: string;
	max: number;
	eligible: EggSelector;
}

export type PeriodicEffect =
	| { type: 'multiplyStat'; stat: string; value: number }
	| { type: 'guaranteeVariant'; variant: string };

export interface PeriodicDef {
	id: string;
	name: string;
	every: number;
	trigger: 'batch' | 'egg';
	affects?: 'oneEgg' | 'allEggs';
	when: Condition;
	effect: PeriodicEffect;
}

export interface MechanicsDef {
	hatch: { baseSeconds: number; maxEggsPerHatch: number };
	periodic: PeriodicDef[];
}

export interface InjectionDef {
	id: string;
	name: string;
	pets: { id: string; chance: number; exemptFrom?: string[] }[];
	exemptFrom?: string[];
	notes?: string;
	schedule: { date?: string; weekday?: number; pet: string; eggs: EggTarget }[];
}

export interface TrueLuckDef {
	id: string;
	name: string;
	pets: PetSelector;
	stacking: 'multiply' | 'add';
	appliesToInjected: boolean;
	notes?: string;
}

export interface SuperEnchantDef {
	id: string;
	name: string;
	family: string;
	weight: number;
	effect: {
		stat: string;
		value: number | { every: number; multiplier: number };
		unit: string;
	};
	notes?: string;
}

export interface GameData {
	pets: PetDef[];
	eggs: EggDef[];
	worlds: WorldDef[];
	tags: { pets: TagDef[]; eggs: TagDef[] };
	stats: StatDef[];
	sources: SourceDef[];
	poolRules: PoolRuleDef[];
	variants: VariantDef[];
	slots: SlotDef[];
	mechanics: MechanicsDef;
	injections: InjectionDef[];
	trueLuck: TrueLuckDef[];
	superEnchants: SuperEnchantDef[];
	menuDisplay: MenuDisplayDef;
}

export type MenuFormat =
	| { type: 'percentAboveOne'; rounding: 'floor' | 'round' }
	| { type: 'multiplier'; decimals: number; trimZeros?: boolean }
	| { type: 'oneIn' }
	| { type: 'percent'; rounding: 'floor' | 'round' };

export interface MenuLineDef {
	id: string;
	stat: string;
	format: MenuFormat;
	excludeStages?: string[];
	eggByWorld?: Record<string, string>;
	notes?: string;
}

export interface MenuDisplayDef {
	fallbackWorld: string;
	notes?: string;
	lines: MenuLineDef[];
}

export interface SourceSelection {
	level?: string;
	count?: number;
	options?: string[];
}

export interface Selection {
	sources?: Record<string, SourceSelection | boolean>;
	slots?: Record<string, string[]>;
	date?: Date;
	eggsPerHatch?: number;
	infinityWorld?: string;
	manualStats?: Record<string, number>;
	injections?: Record<string, string[]>;
}

export interface CalculateView {
	state?: string;
	variants?: Record<string, boolean>;
	trueLuck?: Record<string, number>;
}

export interface Contribution {
	source: string;
	stage: string;
	value: number;
}

export interface StatResult {
	value: number;
	contributions: Contribution[];
}

export interface PetResult {
	id: string;
	name: string;
	rarity: Rarity;
	tags: string[];
	baseChance: number;
	injectedBy?: string;
	chance: number;
	variantChances: Record<string, number>;
	combos: Record<string, number>;
	variantOverrides?: Record<string, string>;
	trueLuck: number;
}

export interface VariantInfo {
	enabled: boolean;
	availableBy: string[];
}

export interface EggResult {
	egg: string;
	state?: string;
	variants: Record<string, VariantInfo>;
	stats: Record<string, number>;
	pets: PetResult[];
	states: { weight: number; multipliers: Record<string, number> }[];
}
