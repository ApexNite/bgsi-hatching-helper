import { bountyPets, defaultSettings, sanitizeEggsPerHatch, setCount } from './hatch-settings';
import { CHANCE_DISPLAY_MODES } from '#lib/results/chance-format.js';
import type { GameData } from '#lib/calc/index.js';
import type { HatchSettings } from './hatch-settings';
import { isSessionMinutes, normalizeHatchTimeMode } from '#lib/results/hatch-time-options.js';
import { sanitizePetAggregates } from '#lib/results/pet-aggregates.js';

export const SETTINGS_COOKIE_NAME = 'bgsi-hatching-helper-settings';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const COOKIE_MAX_BYTES = 4096;

export interface SettingsCookieAccess {
	read: () => string;
	write: (cookie: string) => void;
}

export interface PersistedCalculatorState {
	settings: HatchSettings;
	mode: 'calculated' | 'manual';
	manualValues: Record<string, number | undefined>;
	showXl?: boolean;
	showSuper?: boolean;
	clearedInputs?: { eggsPerHatch?: boolean; sourceCounts?: string[]; sessionMinutes?: boolean };
}

export type SettingsCookieLoad =
	| { status: 'missing' | 'invalid' | 'unavailable' }
	| ({ status: 'loaded' } & PersistedCalculatorState);

export type SettingsCookieSave = 'saved' | 'too-large' | 'write-failed';

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteString(value: unknown): string | undefined {
	return typeof value === 'string' ? value : undefined;
}

function finiteNumber(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function getCookieValue(cookieString: string): string | undefined {
	const prefix = `${SETTINGS_COOKIE_NAME}=`;
	return cookieString
		.split(';')
		.map((part) => part.trim())
		.find((part) => part.startsWith(prefix))
		?.slice(prefix.length);
}

function sanitizeSettings(raw: Record<string, unknown>, data: GameData): HatchSettings {
	const settings = defaultSettings();
	const eggIds = new Set(data.eggs.filter((egg) => !egg.disabled).map((egg) => egg.id));
	const worldIds = new Set(data.worlds.map((world) => world.id));
	const sourceById = new Map(data.sources.map((source) => [source.id, source]));

	const egg = finiteString(raw.egg);
	if (egg && eggIds.has(egg)) settings.egg = egg;
	const eggState = finiteString(raw.eggState);
	if (
		eggState &&
		data.eggs
			.find((entry) => entry.id === settings.egg)
			?.states?.some((state) => state.id === eggState)
	)
		settings.eggState = eggState;
	const world = finiteString(raw.infinityWorld);
	if (world && worldIds.has(world)) settings.infinityWorld = world;
	settings.eggsPerHatch = sanitizeEggsPerHatch(finiteNumber(raw.eggsPerHatch));
	if (isSessionMinutes(raw.sessionMinutes)) settings.sessionMinutes = raw.sessionMinutes;
	settings.chanceDisplay =
		CHANCE_DISPLAY_MODES.find((mode) => mode === raw.chanceDisplay) ?? 'auto';
	settings.compactChances = raw.compactChances === true;
	settings.petTable = normalizeHatchTimeMode(raw.petTable);
	settings.petAggregates = sanitizePetAggregates(raw.petAggregates);
	settings.hideNonSpecialPets = raw.hideNonSpecialPets === true;
	settings.hideLegendaryPets = raw.hideLegendaryPets === true;

	if (isRecord(raw.sources)) {
		settings.sources = {};
		for (const [id, value] of Object.entries(raw.sources)) {
			const source = sourceById.get(id);
			if (!source) continue;

			if (value === true && !source.levels?.length && !source.count && !source.options?.length) {
				settings.sources[id] = true;
				continue;
			}
			if (!isRecord(value) || Object.keys(value).length !== 1) continue;

			const level = finiteString(value.level);
			if (level && source.levels?.some((entry) => entry.id === level)) {
				settings.sources[id] = { level };
			} else {
				const count = finiteNumber(value.count);
				if (count !== undefined && source.count) setCount(settings, source, count);
			}
			if (Array.isArray(value.options) && source.options) {
				const validOptions = new Set(source.options.map((option) => option.id));
				const options = [
					...new Set(
						value.options.filter(
							(option): option is string => typeof option === 'string' && validOptions.has(option)
						)
					)
				];
				if (options.length) settings.sources[id] = { options };
			}
		}
	}

	if (isRecord(raw.bounties)) {
		const validEggs = new Set(data.eggs.map((egg) => egg.id));
		const validPets = new Set(bountyPets(data).map((pet) => pet.id));
		for (const [egg, pet] of Object.entries(raw.bounties)) {
			if (validEggs.has(egg) && (pet === null || (typeof pet === 'string' && validPets.has(pet)))) {
				settings.bounties[egg] = pet as string | null;
			}
		}
	}

	return settings;
}

function sanitizeManualValues(
	raw: unknown,
	defaults: Record<string, number | undefined>
): Record<string, number | undefined> {
	const values = { ...defaults };
	if (!isRecord(raw)) return values;

	for (const id of Object.keys(defaults)) {
		const value = raw[id];
		if (value === null) values[id] = undefined;
		else {
			const number = finiteNumber(value);
			if (number !== undefined && number >= 0) values[id] = number;
		}
	}
	return values;
}

function isValidPayload(value: unknown): value is {
	version: 1;
	settings: Record<string, unknown>;
	mode?: unknown;
	manualValues?: unknown;
	showXl?: unknown;
	showSuper?: unknown;
	clearedInputs?: unknown;
} {
	return (
		isRecord(value) &&
		value.version === 1 &&
		isRecord(value.settings) &&
		isRecord(value.settings.sources) &&
		isRecord(value.settings.bounties)
	);
}

export function readSettingsCookie(
	cookie: SettingsCookieAccess,
	data: GameData,
	manualDefaults: Record<string, number | undefined>
): SettingsCookieLoad {
	let cookieString: string;
	try {
		cookieString = cookie.read();
	} catch {
		return { status: 'unavailable' };
	}

	const encoded = getCookieValue(cookieString);
	if (encoded === undefined) return { status: 'missing' };

	let payload: unknown;
	try {
		payload = JSON.parse(decodeURIComponent(encoded));
	} catch {
		return { status: 'invalid' };
	}
	if (!isValidPayload(payload)) return { status: 'invalid' };

	return {
		status: 'loaded',
		settings: sanitizeSettings(payload.settings, data),
		mode: payload.mode === 'manual' ? 'manual' : 'calculated',
		manualValues: sanitizeManualValues(payload.manualValues, manualDefaults),
		showXl: payload.showXl === true,
		showSuper: payload.showSuper === true,
		clearedInputs: isRecord(payload.clearedInputs)
			? {
					eggsPerHatch: payload.clearedInputs.eggsPerHatch === true,
					sessionMinutes: payload.clearedInputs.sessionMinutes === true,
					sourceCounts: Array.isArray(payload.clearedInputs.sourceCounts)
						? [
								...new Set(
									payload.clearedInputs.sourceCounts.filter(
										(id): id is string =>
											typeof id === 'string' &&
											data.sources.some((source) => source.id === id && source.count)
									)
								)
							]
						: []
				}
			: undefined
	};
}

export function writeSettingsCookie(
	cookie: SettingsCookieAccess,
	state: PersistedCalculatorState
): SettingsCookieSave {
	const payload = {
		version: 1,
		settings: state.settings,
		mode: state.mode,
		showXl: state.showXl === true,
		showSuper: state.showSuper === true,
		clearedInputs: state.clearedInputs,
		manualValues: Object.fromEntries(
			Object.entries(state.manualValues).map(([id, value]) => [id, value ?? null])
		)
	};
	const value = encodeURIComponent(JSON.stringify(payload));
	const cookieValue = `${SETTINGS_COOKIE_NAME}=${value}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax`;
	if (cookieValue.length > COOKIE_MAX_BYTES) return 'too-large';

	try {
		cookie.write(cookieValue);
		return getCookieValue(cookie.read()) === value ? 'saved' : 'write-failed';
	} catch {
		return 'write-failed';
	}
}
