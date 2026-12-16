import { getLocale, isLocale } from '#lib/paraglide/runtime.js';
import { m } from '#lib/paraglide/messages.js';

export const CHANCE_DISPLAY_MODES = ['auto', 'percent', 'fraction'] as const;
export type ChanceDisplayMode = (typeof CHANCE_DISPLAY_MODES)[number];

export function formatChance(
	chance: number,
	locale: string = getLocale(),
	display: ChanceDisplayMode = 'auto',
	compact = false
): string {
	if (!Number.isFinite(chance) || chance < 0 || chance > 1) {
		throw new RangeError('Chance must be a finite probability between 0 and 1');
	}

	if (chance === 0) return '-';

	const percent = chance * 100;
	const formatPercent = (precise = false) => {
		const numberFormat = new Intl.NumberFormat(locale, {
			style: 'percent',
			...(compact && percent < 0.001 ? { notation: 'scientific' } : {}),
			...(precise
				? { maximumSignificantDigits: 3 }
				: { maximumFractionDigits: percent < 10 ? 2 : 1 })
		});
		return numberFormat.format(chance);
	};
	const compactThreshold = compact ? 1_000_000 : 10_000_000_000_000;
	const formatFraction = () => {
		const denominator = Math.round(1 / chance);
		const value = new Intl.NumberFormat(
			locale,
			denominator >= compactThreshold
				? {
						notation: denominator >= 1e15 ? 'scientific' : 'compact',
						maximumSignificantDigits: 3
					}
				: undefined
		).format(denominator);
		return m.format_fraction({ value }, { locale: isLocale(locale) ? locale : getLocale() });
	};

	if (display === 'percent') return formatPercent(true);
	if (display === 'fraction') return formatFraction();

	if (chance > 0.001) {
		return formatPercent();
	}
	return formatFraction();
}
