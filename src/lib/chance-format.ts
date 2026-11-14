import { getLocale } from '#lib/paraglide/runtime.js';

export function formatChance(chance: number, locale: string = getLocale()): string {
	if (!Number.isFinite(chance) || chance < 0 || chance > 1) {
		throw new RangeError('Chance must be a finite probability between 0 and 1');
	}
	if (chance === 0) return '-';
	const numberFormat = new Intl.NumberFormat(locale, { maximumSignificantDigits: 6 });
	if (chance > 0.001) return `${numberFormat.format(chance * 100)}%`;
	return `1 / ${new Intl.NumberFormat(locale).format(Math.round(1 / chance))}`;
}
