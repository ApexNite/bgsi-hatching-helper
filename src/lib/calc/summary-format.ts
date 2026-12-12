import type { SummaryStatId, SummaryView } from './summary';

export function formatSummaryNumber(
	id: SummaryStatId,
	value: number,
	view: SummaryView,
	locale: string
): string {
	const isPercent = id === 'luck' || id === 'hatchSpeed';
	const isChance =
		id === 'shinyChance' || id === 'mythicChance' || id === 'shinyMythic' || id === 'xlChance';
	const displayedValue = isChance ? 1 / value : value;
	if (Math.abs(displayedValue) >= 1_000_000) {
		return new Intl.NumberFormat(locale, {
			...(isPercent ? { style: 'percent' } : {}),
			notation: Math.abs(displayedValue) >= 1e15 ? 'scientific' : 'compact',
			maximumSignificantDigits: 3,
			roundingMode:
				id === 'luck' ||
				id === 'celestialLuck' ||
				id === 'infinityLuck' ||
				(view === 'debug' && (id === 'shinyChance' || id === 'mythicChance'))
					? 'floor'
					: id === 'hatchSpeed'
						? 'ceil'
						: 'halfExpand'
		}).format(isPercent ? displayedValue / 100 : displayedValue);
	}

	if (id === 'luck' || id === 'hatchSpeed') {
		return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
			(id === 'luck' ? Math.floor(value) : Math.ceil(value)) / 100
		);
	}

	if (id === 'shinyChance' || id === 'mythicChance' || id === 'shinyMythic' || id === 'xlChance') {
		value = 1 / value;
		return new Intl.NumberFormat(locale, {
			maximumFractionDigits: 1,
			roundingMode:
				view === 'debug' && (id === 'shinyChance' || id === 'mythicChance') ? 'floor' : 'halfExpand'
		}).format(value);
	}

	return new Intl.NumberFormat(locale, {
		minimumFractionDigits: id === 'eggsPerSecond' ? 2 : 0,
		maximumFractionDigits: id === 'secretLuck' ? 3 : 2,
		roundingMode: id === 'infinityLuck' || id === 'celestialLuck' ? 'floor' : 'halfExpand'
	}).format(value);
}
