import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { planSync, summarizeChanges } from '../sync-bgsi-plan.js';
import { syncBgsi } from '../sync-bgsi.js';

const local = {
	pets: [
		{ id: 'bear', name: 'Bear', rarity: 'rare', tags: [] },
		{ id: 'retired-pet', name: 'Retired Pet', rarity: 'rare', tags: [] }
	],
	stats: [
		{ id: 'bear', tier: 3, stats: { Bubbles: 2, Coins: 10 } },
		{ id: 'retired-pet', stats: { Bubbles: 5 } }
	],
	eggs: [
		{
			id: 'common-egg',
			name: 'Common Egg',
			tags: ['local-rule'],
			pets: [{ id: 'bear', chance: 0.05 }]
		},
		{
			id: 'retired-egg',
			name: 'Retired Egg',
			tags: [],
			pets: [{ id: 'bear', chance: 1 }]
		}
	],
	worlds: [{ id: 'the-overworld', name: 'The Overworld' }],
	injections: [
		{
			id: 'secret-bounty',
			name: 'Secret Bounty',
			pets: [{ id: 'bear', chance: 2e-10 }],
			exemptFrom: ['secret-luck'],
			schedule: [{ date: '2026-10-23', pet: 'bear', eggs: { ids: ['common-egg'] } }]
		}
	]
};

const remote = {
	pets: [
		{
			name: 'Bear',
			rarity: 'Rare',
			stats: { Bubbles: 3 },
			variants: { normal: '/api/v1/assets/10?size=150&format=webp' }
		},
		{
			name: 'New Pet',
			rarity: 'Celestial',
			stats: { Bubbles: 20 },
			variants: { normal: '/api/v1/assets/11?size=150&format=webp' }
		}
	],
	eggs: [
		{
			name: 'Common Egg',
			release_date: '2025-01-01',
			image: '/api/v1/assets/20?size=150&format=webp',
			pets: [{ name: 'Bear', chance: 10 }]
		},
		{
			name: 'New Egg',
			release_date: '2026-12-01',
			image: '/api/v1/assets/20?size=150&format=webp',
			world: 'The Overworld',
			pets: [
				{ name: 'Bear', chance: 50 },
				{ name: 'New Pet', chance: 50 }
			]
		}
	],
	bounties: [
		{
			date: '2026-12-01',
			egg: 'Common Egg',
			pet: 'Bear',
			chance: 2e-10,
			verification_status: 'observed'
		},
		{
			date: '2026-12-02',
			egg: 'New Egg',
			pet: 'New Pet',
			chance: 4e-10,
			verification_status: 'forecast'
		}
	]
};

async function fixture(t, source = local) {
	const directory = await mkdtemp(join(tmpdir(), 'bgsi-sync-'));
	t.after(() => rm(directory, { recursive: true, force: true }));
	const data = join(directory, 'src', 'lib', 'assets', 'data');
	await mkdir(data, { recursive: true });
	for (const [name, value] of Object.entries({
		pets: source.pets,
		'pet-stats': source.stats,
		eggs: source.eggs,
		worlds: source.worlds,
		injections: source.injections
	}))
		await writeFile(join(data, `${name}.json`), JSON.stringify(value));
	await mkdir(join(directory, 'src', 'lib', 'assets', 'images'), { recursive: true });
	return { directory, data };
}

function fetcherFor(data = remote) {
	return async (url) => {
		if (url.endsWith('/value-list')) return Response.json({ pets: data.pets });
		if (url.endsWith('/eggs')) return Response.json({ items: data.eggs });
		if (url.endsWith('/bounties')) return Response.json({ items: data.bounties });
		return new Response(data.image ?? Buffer.from('not-an-image'), { status: 503 });
	};
}

test('plans current API data and exposes add, update, and removal candidates', () => {
	const plan = planSync(local, remote);
	assert.deepEqual(
		plan.pets.changes.added.map((pet) => pet.name),
		['New Pet']
	);
	assert.deepEqual(
		plan.pets.changes.removed.map((pet) => pet.name),
		['Retired Pet']
	);
	assert.deepEqual(
		plan.stats.changes.removed.map((entry) => entry.id),
		['retired-pet']
	);
	assert.deepEqual(
		plan.eggs.candidates.map(({ name, kind, releaseDate }) => [name, kind, releaseDate]),
		[
			['New Egg', 'add', '2026-12-01'],
			['Common Egg', 'update', '2025-01-01']
		]
	);
	assert.deepEqual(
		plan.eggs.removals.map((egg) => egg.name),
		['Retired Egg']
	);
	assert.deepEqual(summarizeChanges(local.pets, plan.pets.after), {
		added: 1,
		updated: 0,
		removed: 1
	});
	assert.deepEqual(plan.stats.after[0], {
		id: 'bear',
		tier: 3,
		stats: { Bubbles: 3, Coins: 10 }
	});
});

test('rejects incomplete or ambiguous API payloads before planning', () => {
	assert.throws(() => planSync(local, { ...remote, pets: [] }), /expected nonempty pets array/);
	assert.throws(
		() => planSync(local, { ...remote, eggs: [remote.eggs[0], remote.eggs[0]] }),
		/Duplicate BGSI eggs/
	);
	assert.throws(
		() =>
			planSync(local, {
				...remote,
				eggs: [{ ...remote.eggs[0], pets: [{ name: 'Missing Pet', chance: 100 }] }]
			}),
		/unknown pet Missing Pet/
	);
});

test('preserves the locally defined Infinity Egg even when absent from the API', async (t) => {
	const source = structuredClone(local);
	const infinity = {
		id: 'infinity-egg',
		name: 'Infinity Egg',
		tags: [],
		pets: [],
		infinity: { rarities: [{ rarity: 'common', chance: 1 }], rarityRules: [] }
	};
	source.eggs.unshift(infinity);
	const plan = planSync(source, remote);
	assert.equal(
		plan.eggs.removals.some((egg) => egg.id === 'infinity-egg'),
		false
	);
	const withInfinity = planSync(source, {
		...remote,
		eggs: [...remote.eggs, { name: 'Infinity Egg' }]
	});
	assert.equal(
		withInfinity.eggs.candidates.some((egg) => egg.name === 'Infinity Egg'),
		false
	);
	const { directory, data } = await fixture(t, source);
	const apiData = {
		...remote,
		pets: remote.pets.map((pet) => ({ name: pet.name, rarity: pet.rarity, stats: pet.stats })),
		eggs: remote.eggs.map((egg) => ({ ...egg, image: undefined }))
	};
	await syncBgsi({ directory, fetcher: fetcherFor(apiData), yes: true });
	const eggs = JSON.parse(await readFile(join(data, 'eggs.json'), 'utf8'));
	assert.deepEqual(
		eggs.find((egg) => egg.id === 'infinity-egg'),
		infinity
	);
});

test('ignores super enchants without hiding other duplicate pet names', () => {
	const enchant = { name: 'Bear', rarity: 'Super Legendary', stats: {} };
	const apiData = {
		...remote,
		pets: [
			...remote.pets,
			enchant,
			{ ...enchant, name: 'Luck Boost' },
			{ ...enchant, name: 'Luck Boost' }
		]
	};
	const plan = planSync(local, apiData);
	assert.equal(plan.stats.after.find((entry) => entry.id === 'bear').stats.Bubbles, 3);
	assert.equal(
		plan.pets.after.some((pet) => pet.name === 'Luck Boost'),
		false
	);
	assert.equal(
		plan.warnings.some((warning) => warning.includes('ambiguous')),
		false
	);
	const duplicate = planSync(local, { ...apiData, pets: [...apiData.pets, remote.pets[0]] });
	assert.ok(duplicate.warnings.some((warning) => warning.includes('ambiguous')));
});

test('excludes history, imports today and forecasts, and replaces revised dates', async (t) => {
	const source = structuredClone(local);
	source.injections[0].schedule.push(
		{ date: '2026-12-04', pet: 'bear', eggs: { ids: ['common-egg'] } },
		{ date: '2026-12-05', pet: 'bear', eggs: { ids: ['common-egg'] } },
		{ date: '2026-12-02', pet: 'bear', eggs: { ids: ['common-egg'] } },
		{ weekday: 1, pet: 'bear', eggs: { ids: ['common-egg'] } }
	);
	const apiData = {
		...remote,
		bounties: [
			{
				...remote.bounties[0],
				date: '2026-11-01',
				pet: 'Unknown Pet',
				verification_status: 'legacy'
			},
			...remote.bounties
		],
		pets: remote.pets.map((pet) => ({ name: pet.name, rarity: pet.rarity, stats: pet.stats })),
		eggs: remote.eggs.map((egg) => ({ ...egg, image: undefined }))
	};
	const { directory, data } = await fixture(t, source);
	const result = await syncBgsi({
		directory,
		fetcher: fetcherFor(apiData),
		now: new Date('2026-11-30T23:59:59-06:00'),
		yes: true
	});
	const [bounty] = JSON.parse(await readFile(join(data, 'injections.json'), 'utf8'));
	assert.deepEqual(
		bounty.schedule.map((entry) => entry.date ?? 'weekday'),
		['weekday', '2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05']
	);
	assert.deepEqual(
		bounty.schedule.find((entry) => entry.date === '2026-12-02'),
		{
			date: '2026-12-02',
			pet: 'new-pet',
			eggs: { ids: ['new-egg'] }
		}
	);
	assert.ok(bounty.pets.some((pet) => pet.id === 'new-pet' && pet.chance === 4e-10));
	assert.equal(
		result.warnings.some((warning) => warning.includes('Unknown Pet')),
		false
	);
});

test('rejects duplicate bounty dates and conflicting chances instead of silently corrupting the schedule', async (t) => {
	const { directory } = await fixture(t);
	const apiData = {
		...remote,
		bounties: [remote.bounties[0], { ...remote.bounties[0], egg: 'New Egg' }]
	};
	await assert.rejects(
		syncBgsi({
			directory,
			fetcher: fetcherFor(apiData),
			now: new Date('2026-12-01T00:00:00Z'),
			dryRun: true
		}),
		/Duplicate BGSI bounty date/
	);
	apiData.bounties[1] = { ...apiData.bounties[1], date: '2026-12-03', chance: 1e-10 };
	await assert.rejects(
		syncBgsi({
			directory,
			fetcher: fetcherFor(apiData),
			now: new Date('2026-12-01T00:00:00Z'),
			dryRun: true
		}),
		/Conflicting BGSI bounty chances/
	);
});

test('reports missing eggs and keeps existing assignments when they cannot be imported', async (t) => {
	const { directory } = await fixture(t);
	const apiData = {
		...remote,
		bounties: [
			{ ...remote.bounties[0], date: '2026-10-23', egg: 'Removed Egg' },
			{ ...remote.bounties[1], pet: 'Unknown Pet' }
		]
	};
	const result = await syncBgsi({
		directory,
		fetcher: fetcherFor(apiData),
		now: new Date('2026-10-23T00:00:00Z'),
		dryRun: true
	});
	assert.deepEqual(result.changes.injections[0].schedule, local.injections[0].schedule);
	assert.ok(result.warnings.some((warning) => warning.includes('Removed Egg')));
	assert.ok(result.warnings.some((warning) => warning.includes('Unknown Pet')));
});

test('updates 4x and 5x egg states under their parent, reviewing newest candidates first', async (t) => {
	const source = structuredClone(local);
	source.eggs.push(
		{
			id: 'creaking-egg',
			name: 'Creaking Egg',
			disabled: true,
			tags: [],
			pets: [{ id: 'bear', chance: 1 }],
			states: [
				{
					id: '4x-luck',
					name: '4x Luck',
					gameName: '4x Luck Creaking Egg',
					tags: [],
					matchesEggId: false,
					pets: [{ id: 'bear', chance: 0.1 }]
				}
			]
		},
		{
			id: 'super-halloween-egg',
			name: 'Super Halloween Egg',
			disabled: true,
			tags: [],
			pets: [{ id: 'bear', chance: 1 }],
			states: [
				{
					id: '5x-luck',
					name: '5x Luck',
					gameName: '5x Luck Super Halloween Egg',
					tags: [],
					matchesEggId: false,
					pets: [{ id: 'bear', chance: 0.1 }]
				}
			]
		}
	);
	const apiData = {
		...remote,
		pets: remote.pets.map((pet) => ({
			name: pet.name,
			rarity: pet.rarity,
			stats: pet.stats
		})),
		eggs: [
			{
				name: '4x Luck Creaking Egg',
				release_date: '2026-11-20',
				pets: [{ name: 'Bear', chance: 80 }]
			},
			{
				name: '5x Luck Super Halloween Egg',
				release_date: '2026-12-01',
				pets: [{ name: 'Bear', chance: 90 }]
			},
			{
				name: 'Newer Egg',
				release_date: '2026-12-02',
				pets: [{ name: 'Bear', chance: 100 }]
			}
		]
	};
	const { directory, data } = await fixture(t, source);
	const prompts = [];
	await syncBgsi({
		directory,
		fetcher: fetcherFor(apiData),
		prompt: async (message) => {
			prompts.push(message);
			return message.startsWith('New egg') ? 'a' : message.startsWith('Stored egg') ? 'u' : 'k';
		},
		confirmFile: async () => true
	});
	assert.deepEqual(
		prompts.slice(0, 3).map((message) => message.split(':')[0]),
		[
			'New egg Newer Egg; release 2026-12-02',
			'Stored egg 5x Luck Super Halloween Egg; release 2026-12-01',
			'Stored egg 4x Luck Creaking Egg; release 2026-11-20'
		]
	);
	const eggs = JSON.parse(await readFile(join(data, 'eggs.json'), 'utf8'));
	assert.equal(eggs.find((egg) => egg.id === 'creaking-egg').states[0].pets[0].chance, 0.8);
	assert.equal(eggs.find((egg) => egg.id === 'super-halloween-egg').states[0].pets[0].chance, 0.9);
	assert.equal(
		eggs.some((egg) => egg.id === 'newer-egg'),
		true
	);
});

test('reviews additions before updates and skips unchanged egg pools', async (t) => {
	const source = structuredClone(local);
	source.eggs[0].releaseDate = '2026-12-01';
	source.eggs[0].pets = [
		{ id: 'bear', chance: 2.4e-9 },
		{ id: 'retired-pet', chance: 0.5 }
	];
	source.eggs[0].states = [
		{
			id: '4x-luck',
			name: '4x Luck',
			gameName: '4x Luck Common Egg',
			tags: [],
			matchesEggId: false,
			pets: [{ id: 'bear', chance: 0.1 }]
		}
	];
	const apiData = {
		pets: [
			{ name: 'Bear', rarity: 'Rare', stats: { Bubbles: 3 } },
			{ name: 'Retired Pet', rarity: 'Rare', stats: { Bubbles: 5 } }
		],
		eggs: [
			{
				name: '4x Luck Common Egg',
				release_date: '2026-12-03',
				pets: [{ name: 'Bear', chance: 20 }]
			},
			{
				name: 'Common Egg',
				release_date: '2026-12-01',
				pets: [
					{ name: 'Retired Pet', chance: 50 },
					{ name: 'Bear', chance: 2.4e-7 }
				]
			},
			{
				name: 'Old New Egg',
				release_date: '2025-01-01',
				pets: [{ name: 'Bear', chance: 100 }]
			},
			{
				name: 'New New Egg',
				release_date: '2026-01-01',
				pets: [{ name: 'Bear', chance: 100 }]
			}
		],
		bounties: remote.bounties
	};
	const { directory, data } = await fixture(t, source);
	const prompts = [];
	const plan = planSync(source, apiData);
	assert.equal(plan.eggs.candidates.find((egg) => egg.name === 'Common Egg').kind, 'same');
	const changed = structuredClone(apiData);
	changed.eggs[1].pets[1].chance = 2.5e-7;
	assert.equal(
		planSync(source, changed).eggs.candidates.find((egg) => egg.name === 'Common Egg').kind,
		'update'
	);
	await syncBgsi({
		directory,
		fetcher: fetcherFor(apiData),
		prompt: async (message) => {
			prompts.push(message);
			return message.startsWith('New egg') ? 'a' : message.startsWith('Stored egg') ? 'u' : 'k';
		},
		confirmFile: async () => true
	});
	assert.deepEqual(
		prompts
			.filter((message) => !message.startsWith('Egg not returned'))
			.map((message) => message.split(':')[0]),
		[
			'New egg New New Egg; release 2026-01-01',
			'New egg Old New Egg; release 2025-01-01',
			'Stored egg 4x Luck Common Egg; release 2026-12-03'
		]
	);
	const eggs = JSON.parse(await readFile(join(data, 'eggs.json'), 'utf8'));
	assert.equal(eggs[0].states[0].pets[0].chance, 0.2);
	assert.deepEqual(eggs[0].pets, source.eggs[0].pets);
});

test('preserves accepted state updates when its parent is also updated', async (t) => {
	const source = structuredClone(local);
	source.eggs[0].states = [
		{
			id: '4x-luck',
			name: '4x Luck',
			gameName: '4x Luck Common Egg',
			tags: [],
			matchesEggId: false,
			pets: [{ id: 'bear', chance: 0.1 }]
		}
	];
	const apiData = {
		...remote,
		pets: remote.pets.map((pet) => ({ name: pet.name, rarity: pet.rarity, stats: pet.stats })),
		eggs: [
			{
				name: '4x Luck Common Egg',
				release_date: '2026-01-01',
				pets: [{ name: 'Bear', chance: 20 }]
			},
			{ name: 'Common Egg', release_date: '2025-01-01', pets: [{ name: 'Bear', chance: 30 }] }
		]
	};
	const { directory, data } = await fixture(t, source);
	await syncBgsi({
		directory,
		fetcher: fetcherFor(apiData),
		prompt: async (message) => (message.startsWith('Stored egg') ? 'u' : 'k'),
		confirmFile: async () => true
	});
	const eggs = JSON.parse(await readFile(join(data, 'eggs.json'), 'utf8'));
	assert.equal(eggs[0].pets[0].chance, 0.3);
	assert.equal(eggs[0].states[0].pets[0].chance, 0.2);
});

test('stopping additions leaves later updates unreviewed and unchanged', async (t) => {
	const { directory, data } = await fixture(t);
	const apiData = {
		...remote,
		pets: remote.pets.map((pet) => ({ name: pet.name, rarity: pet.rarity, stats: pet.stats })),
		eggs: remote.eggs.map((egg) => ({ ...egg, image: undefined }))
	};
	const prompts = [];
	const before = await readFile(join(data, 'eggs.json'), 'utf8');
	await syncBgsi({
		directory,
		fetcher: fetcherFor(apiData),
		prompt: async (message) => {
			prompts.push(message);
			return 'q';
		},
		confirmFile: async (name) => name === 'pets' || name === 'pet-stats'
	});
	assert.equal(prompts.length, 1);
	assert.match(prompts[0], /^New egg New Egg/);
	assert.equal(await readFile(join(data, 'eggs.json'), 'utf8'), before);
});

test('moving past additions allows a Secret Egg update that needs a new pet', async (t) => {
	const source = structuredClone(local);
	source.pets[0].name = 'Round Spitty';
	source.pets[1].name = 'Gigantic Spitty';
	source.eggs[0] = {
		id: 'secret-egg',
		name: 'Secret Egg',
		tags: [],
		pets: [
			{ id: 'bear', chance: 0.99999999975 },
			{ id: 'retired-pet', chance: 2.5e-11 }
		]
	};
	source.injections[0].schedule[0].eggs.ids = ['secret-egg'];
	const apiData = {
		pets: [
			{ name: 'Round Spitty', rarity: 'Rare', stats: { Bubbles: 3 } },
			{ name: 'Gigantic Spitty', rarity: 'Rare', stats: { Bubbles: 5 } },
			{ name: 'Jolly Gigantic Spitty', rarity: 'Secret', stats: { Bubbles: 20 } }
		],
		eggs: [
			{
				name: 'Secret Egg',
				release_date: '2025-08-08',
				pets: [
					{ name: 'Round Spitty', chance: 99.999999975 },
					{ name: 'Jolly Gigantic Spitty', chance: 2.5e-9 }
				]
			},
			{
				name: 'New Egg',
				release_date: '2026-12-01',
				pets: [{ name: 'Round Spitty', chance: 100 }]
			}
		],
		bounties: remote.bounties
	};
	const { directory, data } = await fixture(t, source);
	const prompts = [];
	await syncBgsi({
		directory,
		fetcher: fetcherFor(apiData),
		prompt: async (message) => {
			prompts.push(message);
			return message.startsWith('New egg') ? 'n' : message.startsWith('Stored egg') ? 'u' : 'k';
		},
		confirmFile: async () => true
	});
	assert.match(prompts[0], /^New egg New Egg/);
	assert.match(prompts[1], /^Stored egg Secret Egg/);
	const eggs = JSON.parse(await readFile(join(data, 'eggs.json'), 'utf8'));
	assert.equal(eggs[0].pets[1].id, 'jolly-gigantic-spitty');
	assert.equal(
		eggs.some((egg) => egg.name === 'New Egg'),
		false
	);
});

test('reviews files separately and supports one-at-a-time egg add, skip, and stop', async (t) => {
	const { directory, data } = await fixture(t);
	const image = await sharp({
		create: { width: 10, height: 10, channels: 4, background: '#ff0000' }
	})
		.png()
		.toBuffer();
	const fetcher = async (url) => {
		if (url.endsWith('/value-list')) return Response.json({ pets: remote.pets });
		if (url.endsWith('/eggs')) return Response.json({ items: remote.eggs });
		if (url.endsWith('/bounties')) return Response.json({ items: remote.bounties });
		return new Response(image);
	};
	const reviewed = [];
	const answers = ['a', 'u', 'r'];
	const result = await syncBgsi({
		directory,
		fetcher,
		now: new Date('2026-11-30T12:00:00Z'),
		prompt: async () => answers.shift(),
		confirmFile: async (name) => {
			reviewed.push(name);
			return true;
		}
	});
	assert.deepEqual(reviewed, ['pets', 'pet-stats', 'eggs', 'injections', 'images']);
	assert.equal(
		result.warnings.some((warning) => warning.includes('not returned')),
		false
	);
	const eggs = JSON.parse(await readFile(join(data, 'eggs.json'), 'utf8'));
	assert.deepEqual(
		eggs.map((egg) => egg.name),
		['Common Egg', 'New Egg']
	);
	assert.equal(eggs[0].releaseDate, '2025-01-01');
	assert.equal(eggs[1].releaseDate, '2026-12-01');
	const injections = JSON.parse(await readFile(join(data, 'injections.json'), 'utf8'))[0];
	assert.equal(
		injections.schedule.some((entry) => entry.date === '2026-10-23'),
		false
	);
	assert.ok(injections.schedule.some((entry) => entry.date === '2026-12-01'));
	assert.equal(
		injections.schedule.some((entry) => entry.date === '2026-12-02'),
		true
	);
});

test('declining file reviews leaves every data file unchanged', async (t) => {
	const { directory, data } = await fixture(t);
	const names = ['pets', 'pet-stats', 'eggs', 'injections'];
	const before = await Promise.all(
		names.map((name) => readFile(join(data, `${name}.json`), 'utf8'))
	);
	const answers = ['k', 'k'];
	await syncBgsi({
		directory,
		fetcher: fetcherFor(),
		now: new Date('2026-12-04T00:00:00Z'),
		prompt: async () => answers.shift(),
		confirmFile: async () => false
	});
	for (const [index, name] of names.entries())
		assert.equal(await readFile(join(data, `${name}.json`), 'utf8'), before[index]);
});

test('requires a review callback before any write', async (t) => {
	const { directory, data } = await fixture(t);
	const before = await readFile(join(data, 'pets.json'), 'utf8');
	await assert.rejects(
		syncBgsi({ directory, fetcher: fetcherFor() }),
		/Interactive review is required/
	);
	assert.equal(await readFile(join(data, 'pets.json'), 'utf8'), before);
});

test('dry-run reports all candidate changes without writing', async (t) => {
	const { directory, data } = await fixture(t);
	const before = await readFile(join(data, 'pets.json'), 'utf8');
	const result = await syncBgsi({ directory, fetcher: fetcherFor(), dryRun: true });
	assert.equal(result.changes.pets.length, 2);
	assert.equal(result.changes.eggs.length, 2);
	assert.equal(await readFile(join(data, 'pets.json'), 'utf8'), before);
	await assert.rejects(
		syncBgsi({ directory, dryRun: true, yes: true }),
		/Use either --dry-run or --yes/
	);
});

test('--yes bypasses review and writes only the approved data and local image outputs', async (t) => {
	const { directory } = await fixture(t);
	const image = await sharp({
		create: { width: 10, height: 10, channels: 4, background: '#ff0000' }
	})
		.png()
		.toBuffer();
	let retryCount = 0;
	const fetcher = async (url) => {
		if (url.endsWith('/value-list')) return Response.json({ pets: remote.pets });
		if (url.endsWith('/eggs')) return Response.json({ items: remote.eggs });
		if (url.endsWith('/bounties')) return Response.json({ items: remote.bounties });
		if (url.includes('/10?') && retryCount++ === 0)
			return new Response('Bad Gateway', { status: 502 });
		return new Response(image);
	};
	const result = await syncBgsi({ directory, fetcher, yes: true });
	assert.equal(retryCount, 2);
	assert.equal(
		result.changes.pets.some((pet) => pet.name === 'Retired Pet'),
		false
	);
	assert.equal(
		result.changes.eggs.some((egg) => egg.name === 'Retired Egg'),
		false
	);
	assert.ok(await readFile(join(directory, 'static', 'images', 'pets', 'bear', 'normal.webp')));
	assert.ok(
		await readFile(join(directory, 'src', 'lib', 'assets', 'images', 'eggs', 'common-egg.webp'))
	);
	assert.ok(
		await readFile(join(directory, 'src', 'lib', 'assets', 'images', 'eggs', 'new-egg.webp'))
	);
});

test('API or non-gateway image failures preserve every existing data file', async (t) => {
	const { directory, data } = await fixture(t);
	const original = await Promise.all(
		['pets', 'pet-stats', 'eggs', 'injections'].map((name) =>
			readFile(join(data, `${name}.json`), 'utf8')
		)
	);
	await assert.rejects(
		syncBgsi({
			directory,
			fetcher: async (url) =>
				url.endsWith('/bounties')
					? new Response('unavailable', { status: 503 })
					: fetcherFor()(url),
			yes: true
		}),
		/HTTP 503/
	);
	const brokenImageFetcher = async (url) => {
		if (url.endsWith('/value-list')) return Response.json({ pets: remote.pets });
		if (url.endsWith('/eggs')) return Response.json({ items: remote.eggs });
		if (url.endsWith('/bounties')) return Response.json({ items: remote.bounties });
		return new Response('not found', { status: 404 });
	};
	await assert.rejects(syncBgsi({ directory, fetcher: brokenImageFetcher, yes: true }), /HTTP 404/);
	for (const [index, name] of ['pets', 'pet-stats', 'eggs', 'injections'].entries())
		assert.equal(await readFile(join(data, `${name}.json`), 'utf8'), original[index]);
});

test('persistent image gateway errors skip those images and still sync data', async (t) => {
	const { directory, data } = await fixture(t);
	const fetcher = async (url) => {
		if (url.endsWith('/value-list')) return Response.json({ pets: remote.pets });
		if (url.endsWith('/eggs')) return Response.json({ items: remote.eggs });
		if (url.endsWith('/bounties')) return Response.json({ items: remote.bounties });
		return new Response('gateway unavailable', { status: 502 });
	};
	const result = await syncBgsi({ directory, fetcher, yes: true });
	const pets = JSON.parse(await readFile(join(data, 'pets.json'), 'utf8'));
	assert.ok(pets.some((pet) => pet.name === 'New Pet'));
	assert.equal(
		result.warnings.filter((warning) => warning.includes('HTTP 502 after 3 attempts')).length,
		4
	);
	await assert.rejects(
		readFile(join(directory, 'static', 'images', 'pets', 'bear', 'normal.webp')),
		{ code: 'ENOENT' }
	);
});

test('HTTP 400 skips the invalid image while saving other images and data', async (t) => {
	const { directory, data } = await fixture(t);
	const image = await sharp({
		create: { width: 10, height: 10, channels: 4, background: '#ff0000' }
	})
		.png()
		.toBuffer();
	let invalidRequests = 0;
	const fetcher = async (url) => {
		if (url.endsWith('/value-list')) return Response.json({ pets: remote.pets });
		if (url.endsWith('/eggs')) return Response.json({ items: remote.eggs });
		if (url.endsWith('/bounties')) return Response.json({ items: remote.bounties });
		if (url.includes('/10?')) {
			invalidRequests++;
			return new Response('invalid asset', { status: 400 });
		}
		return new Response(image);
	};
	const result = await syncBgsi({ directory, fetcher, yes: true });
	assert.equal(invalidRequests, 1);
	assert.ok(
		result.warnings.some(
			(warning) => warning.includes('bear/normal.webp') && warning.includes('HTTP 400')
		)
	);
	assert.ok(
		JSON.parse(await readFile(join(data, 'pets.json'), 'utf8')).some(
			(pet) => pet.name === 'New Pet'
		)
	);
	assert.ok(await readFile(join(directory, 'static', 'images', 'pets', 'new-pet', 'normal.webp')));
	await assert.rejects(
		readFile(join(directory, 'static', 'images', 'pets', 'bear', 'normal.webp')),
		{
			code: 'ENOENT'
		}
	);
});
