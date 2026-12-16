import { chanceWithinSeconds, meanSecondsToHatch, secondsForConfidence } from '#lib/calc/hatch.js';
import { formatChance } from '#lib/results/chance-format.js';
import { formatHatchTime } from '#lib/results/hatch-time-format.js';
import { m } from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';

interface HatchTimeOption {
	id: string;
	label: () => string;
	format: (
		chance: number,
		eggsPerSecond: number,
		eggsPerHatch: number,
		sessionMinutes: number,
		compactChances?: boolean
	) => string;
}

export function isSessionMinutes(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export const HATCH_TIME_OPTIONS = [
	{
		id: 'mean',
		label: m.pet_time_mean,
		format: (chance, rate, batch) => formatHatchTime(meanSecondsToHatch(chance, rate, batch))
	},
	{
		id: 'median',
		label: m.pet_time_median,
		format: (chance, rate, batch) => formatHatchTime(secondsForConfidence(chance, rate, 0.5, batch))
	},
	{
		id: 'range',
		label: m.pet_time_range,
		format: (chance, rate, batch) => {
			const low = formatHatchTime(secondsForConfidence(chance, rate, 0.5, batch));
			const high = formatHatchTime(secondsForConfidence(chance, rate, 0.9, batch));
			return low && high ? m.format_range({ start: low, end: high }) : '';
		}
	},
	{
		id: 'confidence99',
		label: m.pet_time_99,
		format: (chance, rate, batch) =>
			formatHatchTime(secondsForConfidence(chance, rate, 0.99, batch))
	},
	{
		id: 'session',
		label: m.pet_time_session,
		format: (chance, rate, batch, minutes, compactChances = false) => {
			if (!(chance > 0) || !isSessionMinutes(minutes)) return '';
			const probability = chanceWithinSeconds(chance, rate, batch, minutes * 60);
			const locale = getLocale();
			if (probability === 0) return new Intl.NumberFormat(locale, { style: 'percent' }).format(0);
			if (chance < 1 && probability > 0.999)
				return m.format_above({ value: formatChance(0.999, locale, 'percent') });
			return formatChance(probability, locale, 'percent', compactChances);
		}
	}
] as const satisfies readonly HatchTimeOption[];

export type HatchTimeMode = (typeof HATCH_TIME_OPTIONS)[number]['id'];

export function normalizeHatchTimeMode(value: unknown): HatchTimeMode | '' {
	return HATCH_TIME_OPTIONS.find((option) => option.id === value)?.id ?? '';
}
