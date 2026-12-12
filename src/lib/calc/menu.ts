import type { Engine } from './engine';
import type { EggDef, MenuFormat, MenuLineDef, Selection } from './types';
import { effectiveEgg } from './context';
import { getLocale, isLocale } from '#lib/paraglide/runtime.js';
import { m } from '#lib/paraglide/messages.js';

export interface MenuLineResult {
	id: string;
	stat: string;
	value: number;
	text: string;
	world: string;
	egg?: string;
}

export interface MenuContext {
	egg?: string;
	state?: string;
	world?: string;
}

export function menuWorld(engine: Engine, selection: Selection, context: MenuContext = {}): string {
	if (context.world) return context.world;
	const menu = engine.data.menuDisplay;
	const egg = context.egg ? engine.data.eggs.find((e) => e.id === context.egg) : undefined;
	if (context.egg && !egg) throw new Error(`Unknown egg "${context.egg}"`);
	if (egg?.world) return egg.world;
	if (egg?.infinity && selection.infinityWorld) return selection.infinityWorld;
	return menu.fallbackWorld;
}

function percentBase(scale: number): number {
	return Number((scale * 100).toPrecision(12));
}

function round(value: number, rounding: 'floor' | 'round'): number {
	return rounding === 'floor' ? Math.floor(value) : Math.round(value);
}

export function formatMenuValue(
	format: MenuFormat,
	multiplier: number,
	scale = 1,
	locale: string = getLocale()
): { value: number; text: string } {
	const messageLocale = isLocale(locale) ? locale : getLocale();
	switch (format.type) {
		case 'percentAboveOne': {
			const value = round((multiplier * scale - 1) * 100, format.rounding);
			return {
				value,
				text: new Intl.NumberFormat(locale, {
					style: 'percent',
					signDisplay: 'always',
					maximumFractionDigits: 0
				}).format(value / 100)
			};
		}
		case 'multiplier': {
			const value = Number((multiplier * scale).toFixed(format.decimals));
			const text = new Intl.NumberFormat(locale, {
				minimumFractionDigits: format.trimZeros ? 0 : format.decimals,
				maximumFractionDigits: format.decimals,
				useGrouping: false
			}).format(value);
			return { value, text: m.format_multiplier({ value: text }, { locale: messageLocale }) };
		}
		case 'oneIn': {
			const value = Math.floor(100 / (percentBase(scale) * multiplier));
			return {
				value,
				text: m.format_fraction(
					{ value: new Intl.NumberFormat(locale).format(value) },
					{ locale: messageLocale }
				)
			};
		}
		case 'percent': {
			const value = round(multiplier * scale * 100, format.rounding);
			return {
				value,
				text: new Intl.NumberFormat(locale, {
					style: 'percent',
					maximumFractionDigits: 0
				}).format(value / 100)
			};
		}
	}
}

export function calculateMenuDisplay(
	engine: Engine,
	selection: Selection,
	context: MenuContext = {}
): MenuLineResult[] {
	const { data } = engine;
	const world = menuWorld(engine, selection, context);
	const gameSelection: Selection = { ...selection, manualStats: undefined };
	const worldOnly: EggDef = { id: '', name: '', world, tags: [], pets: [] };
	const selectedEgg = context.egg ? data.eggs.find((e) => e.id === context.egg) : undefined;
	if (context.egg && !selectedEgg) throw new Error(`Unknown egg "${context.egg}"`);
	const rarityEgg = selectedEgg ? effectiveEgg(selectedEgg, context.state) : undefined;

	return data.menuDisplay.lines.map((line) => {
		const eggId = line.eggByWorld?.[world];
		const egg = eggId ? data.eggs.find((e) => e.id === eggId) : worldOnly;
		const stat = data.stats.find((s) => s.id === line.stat)!;
		const { value: multiplier } = engine.evaluateStatForEggDef(line.stat, gameSelection, egg, {
			excludeStages: line.excludeStages,
			unscaled: true,
			rarityEgg
		});
		return {
			id: line.id,
			stat: line.stat,
			...formatMenuValue(line.format, multiplier, stat.scale),
			world,
			...(eggId ? { egg: eggId } : {})
		};
	});
}

export function menuInputToStat(line: MenuLineDef, input: number): number {
	switch (line.format.type) {
		case 'percentAboveOne':
			return 1 + input / 100;
		case 'multiplier':
			return input;
		case 'oneIn':
			return 1 / input;
		case 'percent':
			return input / 100;
	}
}
