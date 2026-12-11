import { meanSecondsToHatch, secondsForConfidence } from '#lib/calc/index.js';
import { formatHatchTime } from '#lib/hatch-time-format.js';
import { m } from '#lib/paraglide/messages.js';

interface HatchTimeOption {
	id: string;
	label: () => string;
	format: (chance: number, eggsPerSecond: number) => string;
}

export const HATCH_TIME_OPTIONS = [
	{
		id: 'mean',
		label: m.pet_time_mean,
		format: (chance, eggsPerSecond) => formatHatchTime(meanSecondsToHatch(chance, eggsPerSecond))
	},
	{
		id: 'median',
		label: m.pet_time_median,
		format: (chance, eggsPerSecond) =>
			formatHatchTime(secondsForConfidence(chance, eggsPerSecond, 0.5))
	},
	{
		id: 'range',
		label: m.pet_time_range,
		format: (chance, eggsPerSecond) => {
			const low = formatHatchTime(secondsForConfidence(chance, eggsPerSecond, 0.5));
			const high = formatHatchTime(secondsForConfidence(chance, eggsPerSecond, 0.9));
			return low && high ? m.format_range({ start: low, end: high }) : '';
		}
	},
	{
		id: 'confidence99',
		label: m.pet_time_99,
		format: (chance, eggsPerSecond) =>
			formatHatchTime(secondsForConfidence(chance, eggsPerSecond, 0.99))
	}
] as const satisfies readonly HatchTimeOption[];

export type HatchTimeMode = (typeof HATCH_TIME_OPTIONS)[number]['id'];

export function normalizeHatchTimeMode(value: unknown): HatchTimeMode | '' {
	return HATCH_TIME_OPTIONS.find((option) => option.id === value)?.id ?? '';
}
