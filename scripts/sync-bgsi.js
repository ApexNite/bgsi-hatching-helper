import { randomUUID } from 'node:crypto';
import { access, link, mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../', import.meta.url));
const api = 'https://bgsi.io';
const variants = {
	normal: 'normal',
	shiny: 'shiny',
	mythic: 'mythic',
	shinymythic: 'shiny-mythic'
};
const rarities = new Set(['common', 'unique', 'rare', 'epic', 'legendary', 'secret']);
const specialRarities = new Set(['celestial', 'infinity', 'void']);
const isSuperEnchant = (pet) =>
	typeof pet.rarity === 'string' && pet.rarity.toLowerCase() === 'super legendary';
const slug = (name) =>
	name
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');

function assetUrl(path) {
	if (typeof path !== 'string') throw new Error(`Invalid asset path: ${path}`);
	const url = new URL(path, api);
	if (url.origin !== api || !/^\/api\/v1\/assets\/\d+$/.test(url.pathname))
		throw new Error(`Invalid asset path: ${path}`);
	return url.href;
}

function petData(pet) {
	const rarity = typeof pet.rarity === 'string' ? pet.rarity.toLowerCase() : '';
	if (!rarities.has(rarity) && !specialRarities.has(rarity)) return null;
	if (
		!pet.stats ||
		typeof pet.stats !== 'object' ||
		!Number.isFinite(pet.stats.Bubbles) ||
		pet.stats.Bubbles <= 0 ||
		Object.values(pet.stats).some((value) => !Number.isFinite(value))
	)
		return null;
	const tags = specialRarities.has(rarity) ? [rarity] : [];
	const baseRarity = specialRarities.has(rarity) ? 'secret' : rarity;
	if (['legendary', 'secret'].includes(baseRarity) && !pet.variants?.mythic) tags.push('no-mythic');
	return { rarity: baseRarity, tags };
}

function records(value, field, allowDuplicates = false) {
	if (!Array.isArray(value) || !value.length)
		throw new Error(`Invalid BGSI response: expected nonempty ${field} array`);
	const names = new Set();
	const duplicates = new Set();
	for (const entry of value) {
		if (!entry || typeof entry.name !== 'string' || !entry.name.trim())
			throw new Error(`Invalid BGSI ${field} record`);
		if (names.has(entry.name)) {
			duplicates.add(entry.name);
			if (!allowDuplicates) throw new Error(`Duplicate BGSI ${field}: ${entry.name}`);
		}
		names.add(entry.name);
	}
	return { names, duplicates };
}

function mapChanges(before, after) {
	const old = new Map(before.map((entry) => [entry.id, entry]));
	const next = new Map(after.map((entry) => [entry.id, entry]));
	return {
		added: after.filter((entry) => !old.has(entry.id)),
		updated: after.filter(
			(entry) => old.has(entry.id) && JSON.stringify(entry) !== JSON.stringify(old.get(entry.id))
		),
		removed: before.filter((entry) => !next.has(entry.id))
	};
}

export function planSync(local, remote) {
	if (!local?.pets || !local?.stats || !local?.eggs || !local?.injections || !local?.worlds)
		throw new Error('Invalid local data: expected pets, stats, eggs, injections and worlds');
	records(remote.pets, 'pets', true);
	const apiPets = remote.pets.filter((pet) => !isSuperEnchant(pet));
	const { names: apiPetNames, duplicates: ambiguousPets } = records(apiPets, 'pets', true);
	records(remote.eggs, 'eggs');
	if (!Array.isArray(remote.bounties) || !remote.bounties.length)
		throw new Error('Invalid BGSI response: expected nonempty bounties array');

	const pets = structuredClone(local.pets);
	const stats = structuredClone(local.stats);
	const warnings = [];
	if (ambiguousPets.size)
		warnings.push(`Skipped ${ambiguousPets.size} ambiguous API pet names without importing them`);
	const petsByName = new Map(pets.map((pet) => [pet.name, pet]));
	const petIds = new Set(pets.map((pet) => pet.id));
	const statsById = new Map(stats.map((record) => [record.id, record]));
	for (const pet of apiPets) {
		if (ambiguousPets.has(pet.name)) continue;
		const parsed = petData(pet);
		if (!parsed) {
			warnings.push(`Skipped incomplete or unsupported pet: ${pet.name}`);
			continue;
		}
		let existing = petsByName.get(pet.name);
		if (!existing) {
			const id = slug(pet.name);
			if (!id || petIds.has(id)) {
				warnings.push(`Skipped pet with conflicting id "${id}": ${pet.name}`);
				continue;
			}
			existing = { id, name: pet.name, ...parsed };
			pets.push(existing);
			petsByName.set(pet.name, existing);
			petIds.add(id);
		} else {
			const tags = existing.tags.filter((tag) => !specialRarities.has(tag) && tag !== 'no-mythic');
			existing.rarity = parsed.rarity;
			existing.tags = [...tags, ...parsed.tags];
		}
		const record = statsById.get(existing.id);
		if (!record) stats.push({ id: existing.id, stats: pet.stats });
		else record.stats = { ...record.stats, ...pet.stats };
	}

	const apiIds = new Set([...apiPetNames].map((name) => petsByName.get(name)?.id).filter(Boolean));
	const statsPlan = stats.filter((record) => apiIds.has(record.id));
	const syncedPets = pets.filter((pet) => apiPetNames.has(pet.name));
	const petsChanges = mapChanges(local.pets, syncedPets);
	const statsChanges = mapChanges(local.stats, statsPlan);

	const eggPlan = planEggs(local, remote, petsByName);
	warnings.push(...eggPlan.warnings);
	return {
		apiPetNames,
		ambiguousPets,
		pets: { before: local.pets, after: syncedPets, changes: petsChanges },
		stats: { before: local.stats, after: statsPlan, changes: statsChanges },
		eggs: eggPlan,
		warnings
	};
}

function planEggs(local, remote, petsByName) {
	const { names: apiNames } = records(remote.eggs, 'eggs');
	const eggs = structuredClone(local.eggs);
	const ids = new Set(eggs.map((egg) => egg.id));
	const worlds = new Map(local.worlds.map((world) => [world.name, world.id]));
	const candidates = [];
	const warnings = [];
	for (const remoteEgg of remote.eggs) {
		if (remoteEgg.name === 'Infinity Egg') continue;
		if (!Array.isArray(remoteEgg.pets)) throw new Error(`Invalid BGSI egg pool: ${remoteEgg.name}`);
		const pool = remoteEgg.pets.map((entry) => {
			const pet = petsByName.get(entry.name);
			if (!pet || !Number.isFinite(entry.chance) || entry.chance <= 0 || entry.chance > 100)
				throw new Error(`Invalid or unknown pet ${entry.name} in BGSI egg ${remoteEgg.name}`);
			return { id: pet.id, chance: entry.chance / 100 };
		});
		if (!pool.length || new Set(pool.map((entry) => entry.id)).size !== pool.length)
			throw new Error(`Invalid or duplicate pet pool in BGSI egg ${remoteEgg.name}`);
		const existing = local.eggs.find((egg) => egg.name === remoteEgg.name);
		const stateParent = existing
			? undefined
			: local.eggs.find((egg) => egg.states?.some((state) => state.gameName === remoteEgg.name));
		const state = stateParent?.states?.find((entry) => entry.gameName === remoteEgg.name);
		const before = existing ?? state;
		if (before?.pets.length === pool.length) {
			const current = new Map(before.pets.map((pet) => [pet.id, pet.chance]));
			if (
				current.size === pool.length &&
				pool.every((pet) => {
					const chance = current.get(pet.id);
					return (
						chance !== undefined &&
						Math.abs(chance - pet.chance) <=
							Number.EPSILON * Math.max(Math.abs(chance), Math.abs(pet.chance))
					);
				})
			)
				pool.splice(0, pool.length, ...before.pets);
		}
		if (
			remoteEgg.release_date !== undefined &&
			remoteEgg.release_date !== null &&
			(typeof remoteEgg.release_date !== 'string' ||
				!/^\d{4}-\d{2}-\d{2}$/.test(remoteEgg.release_date))
		)
			throw new Error(`Invalid BGSI release date for ${remoteEgg.name}`);
		const release = remoteEgg.release_date ? { releaseDate: remoteEgg.release_date } : {};
		let proposed;
		if (existing) proposed = { ...existing, ...release, pets: pool };
		else if (state) proposed = { ...state, pets: pool };
		else {
			const id = slug(remoteEgg.name);
			if (!id || ids.has(id)) {
				candidates.push({
					name: remoteEgg.name,
					releaseDate: remoteEgg.release_date,
					image: remoteEgg.image,
					stored: false,
					kind: 'blocked',
					reason: `Conflicting egg id "${id}"`,
					before: undefined
				});
				warnings.push(`Skipped ${remoteEgg.name}: conflicting egg id "${id}"`);
				continue;
			}
			proposed = {
				id,
				name: remoteEgg.name,
				...release,
				disabled: true,
				tags: [],
				pets: pool
			};
			ids.add(id);
			if (remoteEgg.world && worlds.has(remoteEgg.world))
				proposed.world = worlds.get(remoteEgg.world);
		}
		const changed = !before || JSON.stringify(before) !== JSON.stringify(proposed);
		candidates.push({
			name: remoteEgg.name,
			releaseDate: remoteEgg.release_date,
			image: remoteEgg.image,
			stored: !!before,
			kind: !before ? 'add' : changed ? 'update' : 'same',
			before,
			proposed,
			parentId: stateParent?.id
		});
	}
	candidates.sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
	const stateParents = new Set(
		candidates.map((candidate) => candidate.parentId).filter((parentId) => parentId)
	);
	const removals = local.eggs
		.filter(
			(egg) => egg.id !== 'infinity-egg' && !apiNames.has(egg.name) && !stateParents.has(egg.id)
		)
		.sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
	return {
		before: local.eggs,
		candidates,
		removals,
		changes: mapChanges(local.eggs, eggs),
		warnings
	};
}

function planInjections(local, remote, petsByName, eggs, today) {
	const injections = structuredClone(local.injections);
	const bounty = injections.find((entry) => entry.id === 'secret-bounty');
	if (!bounty) throw new Error('Missing secret-bounty injection');
	const warnings = [];
	for (const entry of bounty.schedule) {
		if (
			entry.date !== undefined &&
			(typeof entry.date !== 'string' ||
				!/^\d{4}-\d{2}-\d{2}$/.test(entry.date) ||
				Number.isNaN(Date.parse(`${entry.date}T00:00:00Z`)) ||
				new Date(`${entry.date}T00:00:00Z`).toISOString().slice(0, 10) !== entry.date)
		)
			throw new Error(`Invalid local bounty date: ${entry.date}`);
	}
	bounty.schedule = bounty.schedule.filter(
		(entry) => entry.date === undefined || entry.date >= today
	);
	const observed = remote.bounties.filter((entry) => entry?.verification_status === 'observed');
	const seen = new Set();
	for (const entry of observed) {
		if (
			typeof entry.date !== 'string' ||
			!/^\d{4}-\d{2}-\d{2}$/.test(entry.date) ||
			Number.isNaN(Date.parse(`${entry.date}T00:00:00Z`)) ||
			new Date(`${entry.date}T00:00:00Z`).toISOString().slice(0, 10) !== entry.date ||
			typeof entry.egg !== 'string' ||
			typeof entry.pet !== 'string' ||
			!Number.isFinite(entry.chance) ||
			entry.chance <= 0 ||
			entry.chance > 1
		)
			throw new Error('Invalid observed BGSI bounty record');
		if (entry.date < today) continue;
		const key = `${entry.date}\0${entry.egg}`;
		if (seen.has(key)) throw new Error(`Duplicate observed bounty for ${entry.date}: ${entry.egg}`);
		seen.add(key);
		const pet = petsByName.get(entry.pet);
		if (!pet) {
			warnings.push(`Skipped bounty with unknown API pet: ${entry.pet}`);
			continue;
		}
		const bountyPet = bounty.pets.find((candidate) => candidate.id === pet.id);
		if (bountyPet) bountyPet.chance = entry.chance;
		else bounty.pets.push({ id: pet.id, chance: entry.chance });
	}
	for (const entry of observed) {
		if (entry.date < today) continue;
		const pet = petsByName.get(entry.pet);
		if (!pet) continue;
		const egg = eggs.find((candidate) => candidate.name === entry.egg);
		if (!egg) {
			warnings.push(`Skipped bounty without a matching BGSI egg: ${entry.date} ${entry.egg}`);
			continue;
		}
		const schedule = bounty.schedule.find(
			(candidate) => candidate.date === entry.date && candidate.eggs?.ids?.includes(egg.id)
		);
		const proposed = { date: entry.date, pet: pet.id, eggs: { ids: [egg.id] } };
		if (schedule) Object.assign(schedule, proposed);
		else bounty.schedule.push(proposed);
	}
	bounty.schedule.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
	return { before: local.injections, after: injections, warnings };
}

function applyEggChoices(plan, decisions) {
	const eggs = structuredClone(plan.before);
	for (const [key, choice] of decisions) {
		if (!key.startsWith('candidate:')) continue;
		const index = Number(key.slice('candidate:'.length));
		const candidate = plan.candidates[index];
		if (!candidate.proposed) continue;
		if (candidate.kind === 'same' && choice !== 'remove') continue;
		if (candidate.kind === 'add' && choice === 'add') eggs.push(candidate.proposed);
		else if (candidate.kind === 'update' && choice === 'update') {
			if (candidate.parentId) {
				const parent = eggs.find((egg) => egg.id === candidate.parentId);
				const state = parent?.states?.find((entry) => entry.gameName === candidate.name);
				if (state) state.pets = candidate.proposed.pets;
			} else {
				const egg = eggs.find((egg) => egg.id === candidate.proposed.id);
				if (egg) {
					egg.pets = candidate.proposed.pets;
					if (candidate.proposed.releaseDate !== undefined)
						egg.releaseDate = candidate.proposed.releaseDate;
				}
			}
		} else if (choice === 'remove' && candidate.stored && !candidate.parentId) {
			const index = eggs.findIndex((egg) => egg.name === candidate.name);
			if (index >= 0) eggs.splice(index, 1);
		}
	}
	for (const egg of plan.removals) {
		if (decisions.get(`removal:${egg.id}`) !== 'remove') continue;
		const removeIndex = eggs.findIndex((entry) => entry.id === egg.id);
		if (removeIndex >= 0) eggs.splice(removeIndex, 1);
	}
	return eggs;
}

function compareChanges(before, after) {
	const changes = mapChanges(before, after);
	return {
		...changes,
		total: changes.added.length + changes.updated.length + changes.removed.length
	};
}

export function summarizeChanges(before, after) {
	const changes = compareChanges(before, after);
	return {
		added: changes.added.length,
		updated: changes.updated.length,
		removed: changes.removed.length
	};
}

function checkReferences(data) {
	const petIds = new Set(data.pets.map((pet) => pet.id));
	const eggIds = new Set(data.eggs.map((egg) => egg.id));
	for (const record of data.stats)
		if (!petIds.has(record.id))
			throw new Error(`Cannot write: stats reference missing pet ${record.id}`);
	for (const egg of data.eggs) {
		for (const pet of egg.pets ?? [])
			if (!petIds.has(pet.id))
				throw new Error(`Cannot write: egg ${egg.name} references missing pet ${pet.id}`);
		for (const state of egg.states ?? [])
			for (const pet of state.pets ?? [])
				if (!petIds.has(pet.id))
					throw new Error(
						`Cannot write: egg state ${state.gameName} references missing pet ${pet.id}`
					);
	}
	for (const injection of data.injections) {
		for (const entry of injection.pets)
			if (!petIds.has(entry.id))
				throw new Error(
					`Cannot write: injection ${injection.id} references missing pet ${entry.id}`
				);
		for (const entry of injection.schedule) {
			if (!injection.pets.some((pet) => pet.id === entry.pet))
				throw new Error(
					`Cannot write: injection ${injection.id} schedule references missing pet ${entry.pet}`
				);
			for (const id of entry.eggs?.ids ?? [])
				if (!eggIds.has(id))
					throw new Error(`Cannot write: injection ${injection.id} references missing egg ${id}`);
		}
	}
}

async function exists(path) {
	try {
		await access(path);
		return true;
	} catch (error) {
		if (error.code === 'ENOENT') return false;
		throw error;
	}
}

async function fetchJson(url, fetcher) {
	const response = await fetcher(url);
	if (!response.ok) throw new Error(`GET ${url}: HTTP ${response.status}`);
	return response.json();
}

function describeChanges(name, before, after, details) {
	const changes = compareChanges(before, after);
	console.log(
		`${name}.json: ${changes.added.length} added, ${changes.updated.length} updated, ${changes.removed.length} removal candidates`
	);
	if (!details) return changes;
	for (const entry of changes.added) console.log(`  + ${JSON.stringify(entry)}`);
	for (const entry of changes.updated) {
		const old = before.find((item) => item.id === entry.id);
		console.log(
			`  ~ ${entry.id}\n    local: ${JSON.stringify(old)}\n    API:   ${JSON.stringify(entry)}`
		);
	}
	for (const entry of changes.removed) console.log(`  - ${entry.id}: ${JSON.stringify(entry)}`);
	return changes;
}

function listEggCandidates(plan) {
	for (const candidate of plan.candidates)
		console.log(
			`  ${candidate.stored ? 'stored' : 'new'}: ${candidate.name}${candidate.releaseDate ? ` (release ${candidate.releaseDate})` : ''}${candidate.kind === 'update' ? ' [changes]' : ''}`
		);
	for (const egg of plan.removals) console.log(`  not returned by API: ${egg.name}`);
}

async function reviewEggs(plan, { yes, prompt, listAll, allowedPetIds }) {
	const decisions = new Map();
	if (yes) {
		for (let i = 0; i < plan.candidates.length; i++) {
			const candidate = plan.candidates[i];
			if (candidate.kind === 'add' || candidate.kind === 'update')
				decisions.set(`candidate:${i}`, candidate.kind);
		}
		for (const egg of plan.removals) decisions.set(`removal:${egg.id}`, 'remove');
	} else {
		if (listAll) listEggCandidates(plan);
		let answerStopped = false;
		const candidates = plan.candidates
			.map((candidate, index) => ({ candidate, index }))
			.filter(({ candidate }) => candidate.kind === 'add' || candidate.kind === 'update')
			.sort(
				(a, b) => Number(a.candidate.kind === 'update') - Number(b.candidate.kind === 'update')
			);
		let phase;
		let skipAdditions = false;
		for (const { candidate, index: i } of candidates) {
			if (skipAdditions && candidate.kind === 'add') continue;
			if (phase !== candidate.kind) {
				phase = candidate.kind;
				console.log(phase === 'add' ? 'Review new eggs:' : 'Review existing egg updates:');
			}
			const missingPets = candidate.proposed.pets.filter((pet) => !allowedPetIds.has(pet.id));
			if (missingPets.length) {
				console.warn(
					`Skipped review: ${candidate.name} requires ${missingPets.map((pet) => pet.id).join(', ')} in pets.json. Accept the pet changes and run the sync again.`
				);
				continue;
			}
			const release = candidate.releaseDate ? `; release ${candidate.releaseDate}` : '';
			const options =
				candidate.kind === 'add'
					? '[a]dd, [s]kip, [n]ext phase, [l]ist all, [q] stop egg review'
					: candidate.parentId
						? '[u]pdate pool, [k]eep, [l]ist all, [q] stop egg review'
						: '[u]pdate, [k]eep, [r]emove, [l]ist all, [q] stop egg review';
			while (true) {
				const answer = (
					await prompt(
						`${candidate.stored ? 'Stored' : 'New'} egg ${candidate.name}${release}: ${options} `
					)
				)
					.trim()
					.toLowerCase();
				if (answer === 'l' || answer === 'list') {
					listEggCandidates(plan);
					continue;
				}
				if (answer === 'q' || answer === 'stop') {
					answerStopped = true;
					break;
				}
				if (candidate.kind === 'add' && ['n', 'next'].includes(answer)) {
					skipAdditions = true;
					break;
				}
				if (candidate.kind === 'add' && ['a', 'add'].includes(answer)) {
					decisions.set(`candidate:${i}`, 'add');
					break;
				}
				if (candidate.kind === 'update' && ['u', 'update'].includes(answer)) {
					decisions.set(`candidate:${i}`, 'update');
					break;
				}
				if (['s', 'skip', 'k', 'keep'].includes(answer)) break;
				if (!candidate.parentId && ['r', 'remove'].includes(answer)) {
					decisions.set(`candidate:${i}`, 'remove');
					break;
				}
				console.log('Choose one of the listed options.');
			}
			if (answerStopped) break;
		}
		if (!answerStopped) {
			for (const egg of plan.removals) {
				while (true) {
					const answer = (
						await prompt(
							`Egg not returned by API: ${egg.name} [k]eep, [r]emove, [l]ist all, [q] stop egg review `
						)
					)
						.trim()
						.toLowerCase();
					if (answer === 'l' || answer === 'list') {
						listEggCandidates(plan);
						continue;
					}
					if (answer === 'q' || answer === 'stop') {
						answerStopped = true;
						break;
					}
					if (['r', 'remove'].includes(answer)) decisions.set(`removal:${egg.id}`, 'remove');
					else if (['k', 'keep'].includes(answer)) break;
					else {
						console.log('Choose k, r, l or q.');
						continue;
					}
					break;
				}
				if (answerStopped) break;
			}
		}
	}
	return applyEggChoices(plan, decisions);
}

async function downloadImages(images, fetcher, directory) {
	const missing = [];
	for (const image of images) {
		if (!(await exists(join(directory, image.path)))) missing.push(image);
	}
	const downloaded = [];
	const warnings = [];
	for (let i = 0; i < missing.length; i += 6) {
		const batch = await Promise.all(
			missing.slice(i, i + 6).map(async (image) => {
				let response;
				for (let attempt = 0; attempt < 3; attempt++) {
					response = await fetcher(image.url);
					if (response.ok) break;
					if (response.status === 400)
						return {
							failed: { path: image.path, url: image.url, status: response.status, attempts: 1 }
						};
					if (![502, 503, 504].includes(response.status))
						throw new Error(`GET ${image.url}: HTTP ${response.status}`);
					if (attempt === 2)
						return {
							failed: {
								path: image.path,
								url: image.url,
								status: response.status,
								attempts: 3
							}
						};
					await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
				}
				const buffer = await sharp(Buffer.from(await response.arrayBuffer()))
					.resize(128, 128, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
					.webp({ quality: 80, alphaQuality: 90 })
					.toBuffer();
				return { downloaded: { ...image, buffer } };
			})
		);
		for (const result of batch) {
			if (result.failed)
				warnings.push(
					`Skipped image ${result.failed.path}: GET ${result.failed.url}: HTTP ${result.failed.status} after ${result.failed.attempts} ${result.failed.attempts === 1 ? 'attempt' : 'attempts'}`
				);
			else downloaded.push(result.downloaded);
		}
	}
	return { downloaded, warnings };
}

async function writeTransaction(files) {
	const staged = [];
	const committed = [];
	try {
		for (const file of files) {
			await mkdir(dirname(file.path), { recursive: true });
			const temp = `${file.path}.${randomUUID()}.bgsi-sync.tmp`;
			await writeFile(temp, file.content, { flag: 'wx' });
			staged.push({ ...file, temp });
		}
		for (const file of staged) {
			if (file.exclusive) {
				await link(file.temp, file.path);
				committed.push(file);
				await unlink(file.temp);
			} else {
				const original = await readFile(file.path).catch((error) => {
					if (error.code === 'ENOENT') return null;
					throw error;
				});
				await rename(file.temp, file.path);
				committed.push({ ...file, original });
			}
		}
	} catch (error) {
		for (const file of committed.reverse()) {
			if (file.exclusive) await rm(file.path, { force: true });
			else if (file.original === null) await rm(file.path, { force: true });
			else await writeFile(file.path, file.original);
		}
		for (const file of staged) await rm(file.temp, { force: true });
		throw error;
	}
}

export async function syncBgsi({
	directory = root,
	fetcher = fetch,
	now = new Date(),
	dryRun = false,
	yes = false,
	details = false,
	listEggs = false,
	prompt,
	confirmFile
} = {}) {
	if (dryRun && yes) throw new Error('Use either --dry-run or --yes, not both');
	const dataDir = join(directory, 'src', 'lib', 'assets', 'data');
	const readJson = async (name) =>
		JSON.parse(await readFile(join(dataDir, `${name}.json`), 'utf8'));
	const [pets, stats, eggs, worlds, injections, valueList, eggList, bountyList] = await Promise.all(
		[
			readJson('pets'),
			readJson('pet-stats'),
			readJson('eggs'),
			readJson('worlds'),
			readJson('injections'),
			fetchJson(`${api}/api/v1/value-list`, fetcher),
			fetchJson(`${api}/api/v1/eggs`, fetcher),
			fetchJson(`${api}/api/v1/bounties`, fetcher)
		]
	);
	const local = { pets, stats, eggs, worlds, injections };
	const remote = { pets: valueList.pets, eggs: eggList.items, bounties: bountyList.items };
	const plan = planSync(local, remote);
	const accepted = { pets: plan.pets.after, stats: plan.stats.after, eggs: eggs, injections };
	if (dryRun || yes) {
		accepted.eggs = applyEggChoices(
			plan.eggs,
			new Map([
				...plan.eggs.candidates.map((candidate, index) => [`candidate:${index}`, candidate.kind]),
				...plan.eggs.removals.map((egg) => [`removal:${egg.id}`, 'remove'])
			])
		);
	}
	if (!yes && !dryRun) {
		if (!prompt || !confirmFile)
			throw new Error('Interactive review is required; provide review prompts or use --yes.');
		const petChanges = describeChanges('pets', plan.pets.before, plan.pets.after, details);
		accepted.pets =
			!petChanges.total || (await confirmFile('pets', petChanges))
				? plan.pets.after
				: plan.pets.before;
		const petIds = new Set(accepted.pets.map((pet) => pet.id));
		const statsAfter = plan.stats.after.filter((record) => petIds.has(record.id));
		const statsChanges = describeChanges('pet-stats', plan.stats.before, statsAfter, details);
		accepted.stats =
			!statsChanges.total || (await confirmFile('pet-stats', statsChanges))
				? statsAfter
				: plan.stats.before;
	}
	if (!dryRun && !yes) {
		const eggPetIds = new Set(accepted.pets.map((pet) => pet.id));
		const eggProposed = await reviewEggs(plan.eggs, {
			yes,
			prompt,
			listAll: listEggs,
			allowedPetIds: eggPetIds
		});
		const eggChanges = describeChanges('eggs', eggs, eggProposed, details);
		accepted.eggs =
			!eggChanges.total || (await confirmFile('eggs', eggChanges)) ? eggProposed : eggs;
	}
	const acceptedPetsByName = new Map(accepted.pets.map((pet) => [pet.name, pet]));
	const injectionPlan = planInjections(
		local,
		remote,
		acceptedPetsByName,
		accepted.eggs,
		now.toISOString().slice(0, 10)
	);
	const injectionChanges =
		!dryRun && !yes
			? describeChanges('injections', injections, injectionPlan.after, details)
			: compareChanges(injections, injectionPlan.after);
	if (dryRun || yes) accepted.injections = injectionPlan.after;
	else
		accepted.injections =
			!injectionChanges.total || (await confirmFile('injections', injectionChanges))
				? injectionPlan.after
				: injections;
	checkReferences(accepted);
	const selectedData = {
		pets: accepted.pets,
		stats: accepted.stats,
		eggs: accepted.eggs,
		injections: accepted.injections
	};
	const images = [];
	const selectedPets = new Map(accepted.pets.map((pet) => [pet.name, pet]));
	for (const pet of remote.pets) {
		if (isSuperEnchant(pet) || plan.ambiguousPets.has(pet.name)) continue;
		const selected = selectedPets.get(pet.name);
		if (!selected || !pet.variants || typeof pet.variants !== 'object') continue;
		for (const [source, target] of Object.entries(variants)) {
			if (pet.variants[source])
				images.push({
					path: `static/images/pets/${selected.id}/${target}.webp`,
					url: assetUrl(pet.variants[source])
				});
		}
	}
	const selectedEggsByName = new Map(accepted.eggs.map((egg) => [egg.name, egg]));
	for (const egg of remote.eggs) {
		const selected = selectedEggsByName.get(egg.name);
		if (selected && typeof egg.image === 'string')
			images.push({
				path: `src/lib/assets/images/eggs/${selected.id}.webp`,
				url: assetUrl(egg.image)
			});
	}
	const missingCount = [];
	for (const image of images)
		if (!(await exists(join(directory, image.path)))) missingCount.push(image);
	if (!dryRun && missingCount.length && !yes) {
		console.log(
			`Missing images: ${missingCount.length} (pet and egg assets; existing files are kept).`
		);
		if (
			!(await confirmFile('images', {
				added: missingCount,
				updated: [],
				removed: [],
				total: missingCount.length
			}))
		)
			missingCount.length = 0;
	}
	const downloads =
		dryRun || !missingCount.length
			? { downloaded: [], warnings: [] }
			: await downloadImages(missingCount, fetcher, directory);
	if (yes) {
		for (const key of ['pets', 'stats', 'eggs', 'injections'])
			describeChanges(key === 'stats' ? 'pet-stats' : key, local[key], selectedData[key], details);
		console.log(
			'--yes accepts every API-derived add, update and removal candidate in pets.json, pet-stats.json, eggs.json and injections.json; it also writes missing local pet/egg images. No other files are written.'
		);
	}
	if (dryRun) {
		for (const key of ['pets', 'stats', 'eggs', 'injections'])
			describeChanges(key === 'stats' ? 'pet-stats' : key, local[key], selectedData[key], details);
		console.log(`Missing image files: ${missingCount.length}. Dry run writes nothing.`);
		return {
			changes: selectedData,
			imagesMissing: missingCount.length,
			warnings: [...plan.warnings, ...injectionPlan.warnings, ...downloads.warnings]
		};
	}
	const writeQueue = [];
	for (const key of ['pets', 'stats', 'eggs', 'injections']) {
		const name = key === 'stats' ? 'pet-stats' : key;
		if (JSON.stringify(selectedData[key]) === JSON.stringify(local[key])) continue;
		const path = join(dataDir, `${name}.json`);
		const config = (await prettier.resolveConfig(path)) ?? {};
		writeQueue.push({
			path,
			content: await prettier.format(JSON.stringify(selectedData[key], null, '\t'), {
				...config,
				filepath: path
			})
		});
	}
	for (const image of downloads.downloaded) {
		const path = join(directory, image.path);
		writeQueue.push({ path, content: image.buffer, exclusive: true });
	}
	await writeTransaction(writeQueue);
	return {
		changes: selectedData,
		imagesMissing: missingCount.length,
		warnings: [...plan.warnings, ...injectionPlan.warnings, ...downloads.warnings]
	};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const args = process.argv.slice(2);
	const allowed = new Set(['--dry-run', '--yes', '--details', '--list-eggs']);
	if (args.some((arg) => !allowed.has(arg)) || new Set(args).size !== args.length)
		throw new Error('Usage: npm run data:sync -- [--dry-run] [--details] [--list-eggs] [--yes]');
	const dryRun = args.includes('--dry-run');
	const yes = args.includes('--yes');
	if (dryRun && yes) throw new Error('Use either --dry-run or --yes, not both');
	if (!dryRun && !yes && !process.stdin.isTTY)
		throw new Error(
			'Interactive review needs a terminal. Use --dry-run or the explicit --yes bypass.'
		);
	let prompt;
	const ask = async (message) => {
		prompt ??= createInterface({ input: process.stdin, output: process.stdout });
		return prompt.question(message);
	};
	const confirmFile = async (name) => {
		while (true) {
			const target = name === 'images' ? 'missing local images' : `${name}.json`;
			const answer = (await ask(`Apply these changes to ${target}? [y/N] `)).trim().toLowerCase();
			if (['y', 'yes'].includes(answer)) return true;
			if (!answer || ['n', 'no'].includes(answer)) return false;
			console.log('Enter y or n.');
		}
	};
	let result;
	try {
		result = await syncBgsi({
			dryRun,
			yes,
			details: args.includes('--details'),
			listEggs: args.includes('--list-eggs'),
			prompt: ask,
			confirmFile
		});
	} finally {
		prompt?.close();
	}
	for (const warning of result.warnings) console.warn(warning);
	console.log(
		`${dryRun ? 'Dry run: ' : ''}${result.imagesMissing} missing image files. ${dryRun ? 'No files changed.' : 'Review complete.'}`
	);
}
