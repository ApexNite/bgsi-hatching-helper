import { getLocale } from '#lib/paraglide/runtime.js';

export function formatChance(chance: number, locale: string = getLocale()): string {
	if (!Number.isFinite(chance) || chance < 0 || chance > 1) {
		throw new RangeError('Chance must be a finite probability between 0 and 1');
	}
	if (chance === 0) return '-';
	if (chance > 0.001) {
		const percent = chance * 100;
		const numberFormat = new Intl.NumberFormat(locale, {
			maximumFractionDigits: percent < 10 ? 2 : 0
		});
		return `${numberFormat.format(percent)}%`;
	}
	return `1 / ${new Intl.NumberFormat(locale).format(Math.round(1 / chance))}`;
}
