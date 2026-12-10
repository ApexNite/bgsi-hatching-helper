import { describe, expect, it } from 'vitest';
import { createEngine, loadGameData, type EggDef, type SourceDef } from '#lib/calc/index.js';
import {
	DEFAULT_SETTINGS,
	bountyFor,
	bountyPets,
	defaultSettings,
	enchantGroups,
	hasOption,
	sanitizeEggsPerHatch,
	scheduledBounty,
	sectionRows,
	selectOptions,
	selectValue,
	setBounty,
	setCount,
	setOption,
	setPetAggregates,
	setSelectValue,
	toSelection,
	type SelectRow
} from '../hatch-settings';

const data = loadGameData();
const engine = createEngine(data);
const egg = (id: string) => data.eggs.find((e) => e.id === id) as EggDef;
const ids = (eggId: string, categories: string[], multiselect = false) =>
	sectionRows(data, egg(eggId), categories, multiselect).map((r) => r.id);
const select = (eggId: string, categories: string[], id: string) =>
	sectionRows(data, egg(eggId), categories).find((r) => r.id === id) as SelectRow;
const luck = (eggId: string, settings = defaultSettings()) =>
	engine.calculateEgg(eggId, toSelection(data, settings)).stats.luck;

describe('hatch settings defaults', () => {
	it('starts from existing data with Pets Mastery level 6 selected', () => {
		const settings = defaultSettings();
		expect(settings).toEqual(DEFAULT_SETTINGS);
		expect(settings).not.toBe(DEFAULT_SETTINGS);
		expect(settings.sources).toEqual({ 'pets-mastery': { level: 'level-6' } });
		expect(settings.sources).not.toBe(DEFAULT_SETTINGS.sources);
		expect(settings.petTable).toBe('range');
		expect(data.eggs.some((e) => e.id === settings.egg && e.infinity)).toBe(true);
		expect(data.worlds.map((w) => w.id)).toContain(settings.infinityWorld);
		expect(JSON.parse(JSON.stringify(settings))).toEqual(settings);
	});

	it('unlocks eligible variants at level 6 without bypassing mastery gates or exclusions', () => {
		const settings = defaultSettings();
		settings.egg = 'rainbow-egg';
		const mastery = select(settings.egg, ['masteries'], 'pets-mastery');
		const calc = () => engine.calculateEgg(settings.egg, toSelection(data, settings)).pets;
		const eligibleIds = ['hexarium', 'vantaknight'];
		for (const level of ['', 'level-2', 'level-6']) {
			setSelectValue(settings, mastery, level);
			const pets = calc();
			for (const id of eligibleIds) {
				const pet = pets.find((p) => p.id === id)!;
				expect(pet.chance).toBeGreaterThan(0);
				if (!level) expect(pet.combos.shiny).toBe(0);
				else expect(pet.combos.shiny).toBeGreaterThan(0);
				for (const combo of ['mythic', 'shiny-mythic']) {
					if (level === 'level-6') expect(pet.combos[combo]).toBeGreaterThan(0);
					else expect(pet.combos[combo]).toBe(0);
				}
			}
			const common = pets.find((p) => p.rarity === 'common')!;
			expect(common.combos.mythic).toBe(0);
			expect(common.combos['shiny-mythic']).toBe(0);
		}

		settings.egg = 'infinity-egg';
		const excluded = calc().filter((pet) =>
			data.pets.find((p) => p.id === pet.id)?.tags.includes('no-mythic')
		);
		expect(excluded.length).toBeGreaterThan(0);
		for (const pet of excluded) {
			expect(pet.combos.mythic).toBe(0);
			expect(pet.combos['shiny-mythic']).toBe(0);
		}
	});

	it('validates eggs per hatch', () => {
		expect(sanitizeEggsPerHatch(0)).toBe(1);
		expect(sanitizeEggsPerHatch(null)).toBe(1);
		expect(sanitizeEggsPerHatch(7.9)).toBe(7);
		expect(sanitizeEggsPerHatch(500)).toBe(500);
	});

	it('stores only valid aggregate selections', () => {
		const settings = defaultSettings();
		setPetAggregates(settings, ['infinity', 'unknown', 'infinity']);
		expect(settings.petAggregates).toEqual(['infinity']);
		setPetAggregates(settings, []);
		expect(settings.petAggregates).toEqual([]);
	});
});

describe('egg-specific visibility', () => {
	it('shows rift, index and egg buffs only where they apply', () => {
		const eggRows = ['rifts', 'index', 'egg-buffs'];
		expect(ids('infinity-egg', eggRows)).toEqual([]);
		const riftable = data.eggs.find((e) => e.tags.includes('riftable') && e.world) as EggDef;
		expect(ids(riftable.id, eggRows)).toEqual(['rift', `${riftable.world}-index`]);
		expect(ids('starlight-egg', ['egg-buffs'])).toEqual(['christmas-hatchers']);
		expect(ids('hollygala-egg', ['egg-buffs'])).toEqual(['christmas-hatchers']);
	});

	it('includes all Christmas luck upgrades and applies them only to Christmas eggs', () => {
		for (const id of [
			'christmas-luck-upgrade',
			'christmas-secret-luck-upgrade',
			'christmas-infinity-luck-upgrade'
		]) {
			expect(data.sources.some((source) => source.id === id)).toBe(true);
		}

		const rows = sectionRows(data, egg('starlight-egg'), ['upgrades']);
		expect(rows.map((row) => row.id)).toEqual([
			'christmas-luck-upgrade',
			'christmas-secret-luck-upgrade',
			'christmas-infinity-luck-upgrade'
		]);
		expect(ids('common-egg', ['upgrades'])).toEqual([]);
	});

	it('shows Index as one row with Normal and Shiny options', () => {
		const row = sectionRows(data, egg('common-egg'), ['index'])[0];
		expect(row).toMatchObject({ kind: 'options', id: 'the-overworld-index' });
		const index = data.sources.find((s) => s.id === 'the-overworld-index') as SourceDef;
		expect(index.options?.map((o) => o.id)).toEqual(['normal', 'shiny']);

		const settings = defaultSettings();
		const stats = () => engine.calculateEgg('common-egg', toSelection(data, settings)).stats;
		const base = stats();
		setOption(settings, index, 'shiny', true);
		expect(settings.sources[index.id]).toEqual({ options: ['shiny'] });
		expect(stats().luck).toBeCloseTo(base.luck);
		expect(stats().mythicChance).toBeGreaterThan(base.mythicChance);
		setOption(settings, index, 'normal', true);
		expect(settings.sources[index.id]).toEqual({ options: ['normal', 'shiny'] });
		expect(hasOption(settings, index.id, 'normal')).toBe(true);
		expect(stats().luck).toBeCloseTo(base.luck + 0.5);
		setOption(settings, index, 'normal', false);
		setOption(settings, index, 'shiny', false);
		expect(settings.sources).toEqual({ 'pets-mastery': { level: 'level-6' } });
	});

	it('keeps Index options independent when switching worlds and shared within a world', () => {
		const settings = defaultSettings();
		for (const [eggId, id, option] of [
			['common-egg', 'the-overworld-index', 'normal'],
			['showman-egg', 'minigame-paradise-index', 'shiny'],
			['atlantis-egg', 'seven-seas-index', 'normal']
		]) {
			settings.egg = eggId;
			const rows = sectionRows(data, egg(eggId), ['index']);
			expect(rows.map((row) => row.id)).toEqual([id]);
			const row = rows[0];
			if (row.kind !== 'options') throw new Error('Expected Index options');
			expect(hasOption(settings, id, option)).toBe(false);
			setOption(settings, row.source, option, true);
		}

		for (const target of data.eggs.filter((egg) => egg.world)) {
			settings.egg = target.id;
			const rows = sectionRows(data, target, ['index']);
			expect(rows).toHaveLength(1);
			const id = rows[0].id;
			expect(hasOption(settings, id, 'normal')).toBe(target.world !== 'minigame-paradise');
			expect(hasOption(settings, id, 'shiny')).toBe(target.world === 'minigame-paradise');
		}
	});

	it('shows Pet Mastery, Guild Perks and Luckier Together, but not derived Lucky Streak', () => {
		const rows = sectionRows(data, egg('common-egg'), ['masteries']);
		expect(rows.map((r) => [r.id, r.kind])).toEqual([
			['pets-mastery', 'select'],
			['guild-perks', 'select'],
			['luckier-together', 'number']
		]);
	});

	it('shows Premium Daily Perks as a checkbox with no None option', () => {
		const rows = sectionRows(data, egg('common-egg'), ['daily-perks']);
		expect(rows.map((r) => [r.id, r.kind])).toEqual([['premium-daily-perks', 'checkbox']]);
	});

	it('omits sources that only applied to removed eggs', () => {
		const sourceIds = new Set(data.sources.map((source) => source.id));
		expect(data.eggs.every((egg) => !egg.disabled)).toBe(true);
		expect(data.eggs.map((egg) => egg.id)).not.toContain('wintery-egg');
		for (const id of [
			'halloween-luck-upgrade',
			'halloween-secret-luck-upgrade',
			'halloween-infinity-luck-upgrade',
			'halloween-milestone',
			'halloween-shrine',
			'sinister-elixir',
			'sinister-infinity-elixir',
			'snowflake-elixir',
			'leaf-elixir'
		]) {
			expect(sourceIds.has(id)).toBe(false);
		}
	});

	it('groups Aurora IV and its Infinity boost into the elixir multiselect', () => {
		const rows = sectionRows(data, egg('starlight-egg'), ['elixirs'], true);
		const multi = rows.find((r) => r.kind === 'multiselect');
		if (!multi || multi.kind !== 'multiselect') throw new Error('Expected elixir multiselect');
		expect(multi.sources.map((s) => s.id)).toEqual(
			expect.arrayContaining(['aurora-elixir', 'aurora-infinity-elixir'])
		);
		expect(multi.sources.find((s) => s.id === 'aurora-elixir')?.name).toBe('Aurora Elixir IV');
		const infinityRows = sectionRows(data, egg('infinity-egg'), ['elixirs'], true);
		const infinityMulti = infinityRows.find((r) => r.kind === 'multiselect');
		expect(
			infinityMulti?.kind === 'multiselect' && infinityMulti.sources.map((s) => s.id)
		).not.toContain('aurora-elixir');
	});

	it('shows Rift Elixir IV as a special potion only for Rift-potion eggs', () => {
		const rows = sectionRows(data, egg('doodle-egg'), ['elixirs'], true);
		const multi = rows.find((r) => r.kind === 'multiselect');
		if (!multi || multi.kind !== 'multiselect') throw new Error('Expected elixir multiselect');
		expect(multi.sources.find((s) => s.id === 'rift-elixir')?.name).toBe('Rift Elixir IV');
		expect(
			sectionRows(data, egg('common-egg'), ['elixirs'], true).flatMap((row) =>
				row.kind === 'multiselect' ? row.sources.map((source) => source.id) : [row.id]
			)
		).not.toContain('rift-elixir');
	});
});

describe('bounty pets', () => {
	const day = new Date('2026-11-28T12:00:00Z');
	const pets = (eggId: string, settings: ReturnType<typeof defaultSettings>) =>
		engine
			.calculateEgg(eggId, toSelection(data, { ...settings, egg: eggId }, day))
			.pets.map((p) => p.id);

	it('offers every bounty pet', () => {
		expect(bountyPets(data).map((p) => p.id)).toEqual([
			'snowflake-specter',
			'arctic-tundra',
			'nightfall'
		]);
	});

	it("defaults each egg to the day's scheduled bounty", () => {
		const settings = defaultSettings();
		expect(scheduledBounty(data, egg('atlantis-egg'), day)).toBe('nightfall');
		expect(bountyFor(data, settings, egg('atlantis-egg'), day)).toBe('nightfall');
		expect(bountyFor(data, settings, egg('common-egg'), day)).toBeNull();
		expect(bountyFor(data, settings, egg('spikey-egg'), new Date('2026-11-29T12:00:00Z'))).toBe(
			'arctic-tundra'
		);
		expect(pets('atlantis-egg', settings)).toContain('nightfall');
		expect(pets('common-egg', settings)).not.toContain('nightfall');
	});

	it('lets the user pick a different bounty, or none, per egg', () => {
		const settings = defaultSettings();
		setBounty(data, settings, egg('common-egg'), day, 'arctic-tundra');
		setBounty(data, settings, egg('atlantis-egg'), day, null);
		expect(settings.bounties).toEqual({ 'common-egg': 'arctic-tundra', 'atlantis-egg': null });
		expect(pets('common-egg', settings)).toContain('arctic-tundra');
		expect(pets('atlantis-egg', settings)).not.toContain('nightfall');

		setBounty(data, settings, egg('atlantis-egg'), day, 'nightfall');
		expect(settings.bounties).toEqual({ 'common-egg': 'arctic-tundra' });
	});

	it('offers a bounty on the Infinity Egg, defaulting to none', () => {
		const settings = { ...defaultSettings(), egg: 'infinity-egg' };
		const infinity = egg('infinity-egg');
		const calc = () => engine.calculateEgg(infinity.id, toSelection(data, settings, day)).pets;
		expect(bountyFor(data, settings, infinity, day)).toBeNull();
		expect(calc().some((p) => p.injectedBy)).toBe(false);

		setBounty(data, settings, infinity, day, 'snowflake-specter');
		const pool = calc();
		const aquila = pool.find((p) => p.id === 'snowflake-specter');
		expect(aquila?.injectedBy).toBe('secret-bounty');
		expect(aquila?.baseChance).toBe(2e-10);
		expect(pool.reduce((a, p) => a + p.chance, 0)).toBeCloseTo(1);
	});
});

describe('option ordering', () => {
	it('lists potions from Infinity down without a none option', () => {
		const options = selectOptions(select('common-egg', ['potions'], 'lucky-potion'));
		expect(options.map((o) => o.value)).toEqual([
			'infinity',
			'evolved',
			'v',
			'iv',
			'iii',
			'ii',
			'i'
		]);
	});

	it('lists milestones from their highest level', () => {
		for (const id of ['hatching-milestone', 'secret-pets-milestone']) {
			const levels = data.sources.find((s) => s.id === id)?.levels ?? [];
			const options = selectOptions(select('common-egg', ['milestones'], id));
			expect(options[0].value).toBe(levels.at(-1)?.id);
			expect(options.at(-1)?.value).toBe(levels[0].id);
		}
	});
});

describe('custom rift', () => {
	const riftable = data.eggs.find((e) => e.tags.includes('riftable')) as EggDef;

	it('lists presets lowest to highest and Other last', () => {
		const row = select(riftable.id, ['rifts'], 'rift');
		const options = selectOptions(row);
		expect(options.slice(0, -1).map((o) => o.value)).toEqual(row.source.levels?.map((l) => l.id));
		expect(options.at(-2)?.value).toBe('25x');
		expect(options.at(-1)).toMatchObject({ value: 'custom-rift' });
	});

	it('stores and calculates custom values like data-defined levels', () => {
		const row = select(riftable.id, ['rifts'], 'rift');
		const settings = defaultSettings();
		const base = luck(riftable.id, settings);

		setSelectValue(settings, row, '25x');
		const level25 = luck(riftable.id, settings);
		expect(level25).toBeCloseTo(base + 25);

		setSelectValue(settings, row, 'custom-rift');
		expect(selectValue(settings, row)).toBe('custom-rift');
		expect(settings.sources.rift).toBeUndefined();
		expect(luck(riftable.id, settings)).toBeCloseTo(base);

		setCount(settings, row.other!, 25.7);
		expect(settings.sources['custom-rift']).toEqual({ count: 25 });
		expect(luck(riftable.id, settings)).toBeCloseTo(level25);

		setSelectValue(settings, row, '2x');
		const level2 = luck(riftable.id, settings);
		setSelectValue(settings, row, 'custom-rift');
		setCount(settings, row.other!, 2);
		expect(luck(riftable.id, settings)).toBeCloseTo(level2);
		setCount(settings, row.other!, 1);
		expect(luck(riftable.id, settings)).toBeCloseTo(base);
		setCount(settings, row.other!, -3);
		expect(settings.sources['custom-rift']).toEqual({ count: 0 });

		setSelectValue(settings, row, '');
		expect(settings.sources).toEqual({ 'pets-mastery': { level: 'level-6' } });
		expect(selectValue(settings, row)).toBe('');
	});
});

describe('settings to calculation', () => {
	it('passes boosts, eggs per hatch and world to the engine', () => {
		const settings = defaultSettings();
		settings.sources['lucky-potion'] = { level: 'infinity' };
		settings.eggsPerHatch = 3;
		const selection = toSelection(data, settings);
		expect(selection).toMatchObject({ eggsPerHatch: 3, infinityWorld: 'the-overworld' });
		expect(luck('common-egg', settings)).toBeGreaterThan(luck('common-egg'));
	});

	it('applies egg-scoped elixirs only to their target eggs', () => {
		const settings = defaultSettings();
		settings.egg = 'santa-egg';
		const before = luck('santa-egg', settings);
		settings.sources['aurora-elixir'] = true;
		expect(luck('santa-egg', settings)).toBeGreaterThan(before);
		expect(luck('common-egg', settings)).toBeCloseTo(luck('common-egg'));
	});

	it('gives Luckier Together +10% per friend and shows it in the menu luck', () => {
		const settings = defaultSettings();
		const base = luck('common-egg', settings);
		settings.sources['luckier-together'] = { count: 4 };
		expect(luck('common-egg', settings)).toBeCloseTo(base + 0.4);
		expect(data.menuDisplay.lines.find((l) => l.stat === 'luck')?.excludeStages).not.toContain(
			'friendAdd'
		);
	});

	it('pairs Super Enchants with their + version and applies multiple counts', () => {
		const groups = enchantGroups(data, egg('common-egg'), 'enchants');
		const luckBoost = groups.find((g) => g.id === 'super-luck');
		expect(luckBoost?.plus?.id).toBe('super-luck-plus');
		expect(groups.find((g) => g.id === 'high-roller')?.plus).toBeUndefined();
		expect(groups.some((g) => g.id === 'super-luck-plus')).toBe(false);

		const settings = defaultSettings();
		setCount(settings, luckBoost!.base, 2);
		setCount(settings, luckBoost!.plus!, 1);
		setCount(settings, groups.find((g) => g.id === 'high-roller')!.base, 3);
		expect(luck('common-egg', settings)).toBeGreaterThan(luck('common-egg'));
		expect(settings.sources).toMatchObject({
			'super-luck': { count: 2 },
			'super-luck-plus': { count: 1 },
			'high-roller': { count: 3 }
		});
	});
});
