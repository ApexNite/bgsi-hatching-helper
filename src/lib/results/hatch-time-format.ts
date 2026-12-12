import { getLocale } from '#lib/paraglide/runtime.js';

const units = [
	['year', 31_536_000],
	['week', 604_800],
	['day', 86_400],
	['hour', 3_600],
	['minute', 60],
	['second', 1]
] as const;

export function formatHatchTime(seconds: number, locale: string = getLocale()): string {
	if (!Number.isFinite(seconds)) return '';

	if (seconds < 60) {
		if (seconds < 59.95) {
			return new Intl.NumberFormat(locale, {
				style: 'unit',
				unit: 'second',
				unitDisplay: 'narrow',
				minimumFractionDigits: 1,
				maximumFractionDigits: 1
			}).format(seconds);
		}
		seconds = 60;
	}

	const firstIndex = units.findIndex(([, size]) => seconds >= size);
	const firstSize = units[firstIndex][1];
	const remainder = seconds % firstSize;
	const second =
		units.slice(firstIndex + 1).find(([, size]) => remainder >= size) ??
		(remainder > 0 ? units.at(-1) : undefined);
	if (second) {
		seconds += Math.round(remainder / second[1]) * second[1] - remainder;
	}

	const parts: string[] = [];
	for (const [unit, size] of units) {
		const count = Math.floor(seconds / size);
		if (count > 0) {
			const numberOptions: Intl.NumberFormatOptions =
				count >= 1_000_000
					? {
							notation: count >= 1e15 ? 'scientific' : 'compact',
							maximumSignificantDigits: 3
						}
					: { maximumFractionDigits: 0 };
			parts.push(
				new Intl.NumberFormat(locale, {
					style: 'unit',
					unit,
					unitDisplay: 'narrow',
					...numberOptions
				}).format(count)
			);
			seconds %= size;
			if (parts.length === 2) break;
		}
	}
	return parts.join(' ');
}
