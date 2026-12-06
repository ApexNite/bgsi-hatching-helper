import { getLocale } from '#lib/paraglide/runtime.js';

const units = [
	['y', 31_536_000],
	['w', 604_800],
	['d', 86_400],
	['h', 3_600],
	['m', 60],
	['s', 1]
] as const;

export function formatHatchTime(seconds: number, locale: string = getLocale()): string {
	if (!Number.isFinite(seconds)) return '';

	if (seconds < 60) {
		if (seconds < 59.95) {
			return `${new Intl.NumberFormat(locale, {
				minimumFractionDigits: 1,
				maximumFractionDigits: 1
			}).format(seconds)}s`;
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

	const formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
	const parts: string[] = [];
	for (const [unit, size] of units) {
		const count = Math.floor(seconds / size);
		if (count > 0) {
			parts.push(`${formatter.format(count)}${unit}`);
			seconds %= size;
			if (parts.length === 2) break;
		}
	}
	return parts.join(' ');
}
