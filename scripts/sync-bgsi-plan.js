const rarities = new Set(['common', 'unique', 'rare', 'epic', 'legendary', 'secret']);
const specialRarities = new Set(['celestial', 'infinity', 'void']);
export const isSuperEnchant = (pet) =>
	typeof pet.rarity === 'string' && pet.rarity.toLowerCase() === 'super legendary';
const slug = (name) =>
	name
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');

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

export function planInjections(local, remote, petsByName, eggs, today) {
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
	const seen = new Set();
	const chances = new Map();
	for (const entry of remote.bounties) {
		if (
			!entry ||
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
			throw new Error('Invalid BGSI bounty record');
		if (entry.date < today) continue;
		if (seen.has(entry.date)) throw new Error(`Duplicate BGSI bounty date: ${entry.date}`);
		seen.add(entry.date);
		const pet = petsByName.get(entry.pet);
		if (!pet) {
			warnings.push(`Skipped bounty with unknown API pet: ${entry.pet}`);
			continue;
		}
		if (chances.has(pet.id) && chances.get(pet.id) !== entry.chance)
			throw new Error(`Conflicting BGSI bounty chances for ${entry.pet}`);
		chances.set(pet.id, entry.chance);
		const bountyPet = bounty.pets.find((candidate) => candidate.id === pet.id);
		if (bountyPet) bountyPet.chance = entry.chance;
		else bounty.pets.push({ id: pet.id, chance: entry.chance });
	}
	for (const entry of remote.bounties) {
		if (entry.date < today) continue;
		const pet = petsByName.get(entry.pet);
		if (!pet) continue;
		const egg = eggs.find((candidate) => candidate.name === entry.egg);
		if (!egg) {
			warnings.push(`Skipped bounty without a matching BGSI egg: ${entry.date} ${entry.egg}`);
			continue;
		}
		const proposed = { date: entry.date, pet: pet.id, eggs: { ids: [egg.id] } };
		bounty.schedule = bounty.schedule.filter((candidate) => candidate.date !== entry.date);
		bounty.schedule.push(proposed);
	}
	bounty.schedule.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
	return { before: local.injections, after: injections, warnings };
}

export function applyEggChoices(plan, decisions) {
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

export function compareChanges(before, after) {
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
