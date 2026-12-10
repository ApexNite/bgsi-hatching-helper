import { describe, expect, it } from 'vitest';
import { createEngine, loadGameData } from '#lib/calc/index.js';
import { defaultSettings, toSelection } from '../hatch-settings';
import {
	readSettingsCookie,
	SETTINGS_COOKIE_NAME,
	writeSettingsCookie,
	type PersistedCalculatorState,
	type SettingsCookieAccess
} from '../settings-cookie';

const data = loadGameData();
const manualDefaults = { luck: 1, shinyChance: 1000 };

function cookieJar(): { access: SettingsCookieAccess; value: string } {
	let value = '';
	return {
		access: {
			read: () => value,
			write: (cookie) => {
				value = cookie.split(';', 1)[0];
			}
		},
		get value() {
			return value;
		}
	};
}

function state(): PersistedCalculatorState {
	return {
		settings: defaultSettings(),
		mode: 'calculated',
		manualValues: { ...manualDefaults }
	};
}

describe('settings cookie persistence', () => {
	it('round-trips calculator settings, mode, and manual values across reloads', () => {
		const jar = cookieJar();
		const saved = state();
		saved.settings.sources['lucky-potion'] = { level: 'infinity' };
		saved.settings.sources['luckier-together'] = { count: 2 };
		saved.settings.sources['aurora-elixir'] = true;
		saved.settings.bounties['common-egg'] = null;
		saved.settings.chanceDisplay = 'fraction';
		saved.settings.petTable = 'range';
		saved.settings.petAggregates = ['secret', 'infinity'];
		saved.settings.hideNonSpecialPets = true;
		saved.settings.hideLegendaryPets = true;
		saved.mode = 'manual';
		saved.manualValues.luck = 12.5;
		saved.manualValues.shinyChance = undefined;
		saved.showXl = true;
		saved.showSuper = true;

		expect(writeSettingsCookie(jar.access, saved)).toBe('saved');
		const reloaded = readSettingsCookie(jar.access, data, manualDefaults);
		expect(reloaded.status).toBe('loaded');
		if (reloaded.status !== 'loaded') return;
		expect(reloaded).toMatchObject({
			mode: 'manual',
			showXl: true,
			showSuper: true,
			settings: {
				sources: {
					'lucky-potion': { level: 'infinity' },
					'luckier-together': { count: 2 },
					'aurora-elixir': true
				},
				bounties: { 'common-egg': null },
				chanceDisplay: 'fraction',
				petTable: 'range',
				petAggregates: ['secret', 'infinity'],
				hideNonSpecialPets: true,
				hideLegendaryPets: true
			},
			manualValues: { luck: 12.5, shinyChance: undefined }
		});

		// A later edit to a nested setting is written and visible to a fresh page instance.
		const countSetting = reloaded.settings.sources['luckier-together'];
		if (typeof countSetting !== 'object' || !countSetting || !('count' in countSetting)) {
			throw new Error('Expected the saved source count to be present');
		}
		countSetting.count = 4;
		expect(writeSettingsCookie(jar.access, reloaded)).toBe('saved');
		const nextReload = readSettingsCookie(jar.access, data, manualDefaults);
		expect(nextReload.status).toBe('loaded');
		if (nextReload.status === 'loaded') {
			expect(nextReload.settings.sources['luckier-together']).toEqual({ count: 4 });
		}
	});

	it('treats missing (including expired) cookies as a clean first load', () => {
		expect(readSettingsCookie(cookieJar().access, data, manualDefaults)).toEqual({
			status: 'missing'
		});
		expect(defaultSettings().sources).toEqual({ 'pets-mastery': { level: 'level-6' } });
	});

	it('preserves independent Index options across reloads without enabling other worlds', () => {
		const jar = cookieJar();
		const saved = state();
		saved.settings.sources = {
			'the-overworld-index': { options: ['normal'] },
			'minigame-paradise-index': { options: ['shiny'] }
		};
		const engine = createEngine(data);
		expect(writeSettingsCookie(jar.access, saved)).toBe('saved');
		for (let reload = 0; reload < 2; reload++) {
			const loaded = readSettingsCookie(jar.access, data, manualDefaults);
			if (loaded.status !== 'loaded') throw new Error('Expected saved settings');
			expect(loaded.settings.sources).toEqual(saved.settings.sources);
			for (const [egg, luck, mythicChance] of [
				['common-egg', 1.5, 0.01],
				['showman-egg', 1, 0.015],
				['atlantis-egg', 1, 0.01]
			] as const) {
				loaded.settings.egg = egg;
				const result = engine.calculateEgg(egg, toSelection(data, loaded.settings));
				expect(result.stats.luck).toBe(luck);
				expect(result.stats.mythicChance).toBeCloseTo(mythicChance);
			}
			expect(writeSettingsCookie(jar.access, loaded)).toBe('saved');
		}
	});

	it('drops the ambiguous legacy global Index without changing unrelated settings', () => {
		const jar = cookieJar();
		const saved = state();
		saved.settings.sources.index = { options: ['normal', 'shiny'] };
		expect(writeSettingsCookie(jar.access, saved)).toBe('saved');
		const loaded = readSettingsCookie(jar.access, data, manualDefaults);
		if (loaded.status !== 'loaded') throw new Error('Expected saved settings');
		expect(loaded.settings).toEqual(defaultSettings());
	});

	it('preserves enchant counts and other settings from legacy cookies without retaining selection', () => {
		const jar = cookieJar();
		const legacy = {
			...state(),
			version: 1,
			settings: {
				...defaultSettings(),
				egg: 'common-egg',
				enchants: ['super-luck'],
				sources: {
					'super-luck': { count: 2 },
					'super-luck-plus': { count: 1 },
					'high-roller': { count: 3 },
					'lucky-potion': { level: 'infinity' }
				}
			}
		};
		jar.access.write(`${SETTINGS_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(legacy))}`);
		const loaded = readSettingsCookie(jar.access, data, manualDefaults);
		expect(loaded.status).toBe('loaded');
		if (loaded.status !== 'loaded') throw new Error('Expected legacy settings');
		expect(loaded.settings.egg).toBe('common-egg');
		expect(loaded).toMatchObject({ showXl: false, showSuper: false });
		expect(loaded.settings.sources).toEqual(legacy.settings.sources);
		expect(loaded.settings).not.toHaveProperty('enchants');
		expect(writeSettingsCookie(jar.access, loaded)).toBe('saved');
		expect(readSettingsCookie(jar.access, data, manualDefaults)).toMatchObject({
			status: 'loaded',
			settings: { egg: 'common-egg', sources: legacy.settings.sources }
		});
	});

	it.each([
		'skelly-egg',
		'vampire-egg',
		'creaking-egg',
		'luminant-egg',
		'super-halloween-egg',
		'wintery-egg',
		'admin-shadow-egg',
		'admin-diy-egg',
		'thanksgiving-egg'
	])('falls back from removed egg %s and drops its saved settings', (eggId) => {
		const jar = cookieJar();
		const saved = state();
		saved.settings.egg = eggId;
		saved.settings.bounties[eggId] = 'nightfall';
		saved.settings.sources['sinister-elixir'] = { level: 'iv' };
		expect(writeSettingsCookie(jar.access, saved)).toBe('saved');

		const loaded = readSettingsCookie(jar.access, data, manualDefaults);
		expect(loaded.status).toBe('loaded');
		if (loaded.status !== 'loaded') throw new Error('Expected saved settings');
		expect(loaded.settings.egg).toBe(defaultSettings().egg);
		expect(loaded.settings.bounties).not.toHaveProperty(eggId);
		expect(loaded.settings.sources).not.toHaveProperty('sinister-elixir');
		expect(data.eggs.some((egg) => egg.id === eggId)).toBe(false);
	});

	it.each([undefined, 'level-2', 'level-6'])(
		'restores saved Pets Mastery %s exactly across repeated reloads',
		(level) => {
			const jar = cookieJar();
			const saved = state();
			saved.settings.sources = level ? { 'pets-mastery': { level } } : {};
			expect(writeSettingsCookie(jar.access, saved)).toBe('saved');
			for (let reload = 0; reload < 2; reload++) {
				const loaded = readSettingsCookie(jar.access, data, manualDefaults);
				expect(loaded.status).toBe('loaded');
				if (loaded.status !== 'loaded') throw new Error('Expected saved settings');
				expect(loaded.settings.sources).toEqual(saved.settings.sources);
				expect(writeSettingsCookie(jar.access, loaded)).toBe('saved');
			}
		}
	);

	it('rejects malformed or unsupported cookie contents', () => {
		const jar = cookieJar();
		jar.access.write(`${SETTINGS_COOKIE_NAME}=%E0%A4%A`);
		expect(readSettingsCookie(jar.access, data, manualDefaults)).toEqual({ status: 'invalid' });

		jar.access.write(
			`${SETTINGS_COOKIE_NAME}=${encodeURIComponent(JSON.stringify({ version: 99, settings: {} }))}`
		);
		expect(readSettingsCookie(jar.access, data, manualDefaults)).toEqual({ status: 'invalid' });
	});

	it('drops unknown IDs and sanitizes untrusted numeric values', () => {
		const jar = cookieJar();
		const payload = {
			version: 1,
			settings: {
				...defaultSettings(),
				egg: 'not-an-egg',
				infinityWorld: 'not-a-world',
				eggsPerHatch: -2,
				chanceDisplay: 'not-a-mode',
				sources: {
					'not-a-source': true,
					'lucky-potion': { level: 'not-a-level' },
					'luckier-together': { count: -12 }
				},
				bounties: { 'not-an-egg': 'not-a-pet' },
				petAggregates: ['secret', 'secret', 'not-an-option', 1],
				hideNonSpecialPets: 'true',
				hideLegendaryPets: true,
				enchants: ['not-an-enchant']
			},
			mode: 'not-a-mode',
			showXl: 'true',
			showSuper: true,
			manualValues: { luck: -1, shinyChance: 250 }
		};
		jar.access.write(`${SETTINGS_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(payload))}`);

		const loaded = readSettingsCookie(jar.access, data, manualDefaults);
		expect(loaded.status).toBe('loaded');
		if (loaded.status !== 'loaded') return;
		expect(loaded.settings.egg).toBe(defaultSettings().egg);
		expect(loaded.settings.infinityWorld).toBe(defaultSettings().infinityWorld);
		expect(loaded.settings.eggsPerHatch).toBe(1);
		expect(loaded.settings.chanceDisplay).toBe('auto');
		expect(loaded.settings.sources['not-a-source']).toBeUndefined();
		expect(loaded.settings.sources['pets-mastery']).toBeUndefined();
		expect(loaded.settings.sources['lucky-potion']).toBeUndefined();
		expect(loaded.settings.sources['luckier-together']).toEqual({
			count: 0
		});
		expect(loaded.settings.bounties).toEqual({});
		expect(loaded.settings.petAggregates).toEqual(['secret']);
		expect(loaded.settings.hideNonSpecialPets).toBe(false);
		expect(loaded.settings.hideLegendaryPets).toBe(true);
		expect(loaded.settings).not.toHaveProperty('enchants');
		expect(loaded.mode).toBe('calculated');
		expect(loaded).toMatchObject({ showXl: false, showSuper: true });
		expect(loaded.manualValues).toEqual({ luck: 1, shinyChance: 250 });
	});

	it('reports cookie size and write failures explicitly', () => {
		const jar = cookieJar();
		const oversized = state();
		oversized.manualValues['x'.repeat(5000)] = 1;
		expect(writeSettingsCookie(jar.access, oversized)).toBe('too-large');
		expect(jar.value).toBe('');

		expect(
			writeSettingsCookie(
				{
					read: () => '',
					write: () => {
						throw new Error('cookie writes disabled');
					}
				},
				state()
			)
		).toBe('write-failed');
	});
});
