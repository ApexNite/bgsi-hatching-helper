import type { PeriodicDef } from './types';

export interface PeriodicState {
	weight: number;
	multipliers: Record<string, number>;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

export function batchStates(periodic: PeriodicDef[], eggsPerHatch: number): PeriodicState[] {
	const batch = periodic.filter((p) => p.trigger === 'batch' && p.effect.type === 'multiplyStat');
	if (batch.length === 0) return [{ weight: 1, multipliers: {} }];
	const b = Math.max(1, Math.floor(eggsPerHatch));
	const period = batch.reduce((acc, p) => lcm(acc, p.every), 1);
	const hatches = period / gcd(period, b);
	const merged = new Map<string, PeriodicState>();
	const addState = (weight: number, multipliers: Record<string, number>) => {
		if (weight <= 0) return;
		const key = JSON.stringify(Object.entries(multipliers).sort());
		const state = merged.get(key);
		if (state) state.weight += weight;
		else merged.set(key, { weight, multipliers });
	};
	const addTo = (target: Record<string, number>, stat: string, value: number) => {
		target[stat] = (target[stat] ?? 0) + value;
	};
	for (let k = 0; k < hatches; k++) {
		const start = (k * b) % period;
		const all: Record<string, number> = {};
		const one: Record<string, number> = {};
		for (const p of batch) {
			if (p.effect.type !== 'multiplyStat') continue;
			if (Math.floor(start / p.every) < Math.floor((start + b) / p.every)) {
				addTo(p.affects === 'allEggs' ? all : one, p.effect.stat, p.effect.value);
			}
		}
		if (Object.keys(one).length === 0) {
			addState(1 / hatches, all);
			continue;
		}
		const boosted = { ...all };
		for (const [stat, value] of Object.entries(one)) addTo(boosted, stat, value);
		addState(1 / hatches / b, boosted);
		addState((1 / hatches) * ((b - 1) / b), all);
	}
	return [...merged.values()];
}

export function applyGuarantee(chance: number, every: number): number {
	return chance + (1 - chance) / every;
}
