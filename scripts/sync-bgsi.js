import { randomUUID } from 'node:crypto';
import { access, link, mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';
import sharp from 'sharp';
import {
	applyEggChoices,
	compareChanges,
	isSuperEnchant,
	planInjections,
	planSync
} from './sync-bgsi-plan.js';
export { planSync, summarizeChanges } from './sync-bgsi-plan.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const api = 'https://bgsi.io';
const variants = {
	normal: 'normal',
	shiny: 'shiny',
	mythic: 'mythic',
	shinymythic: 'shiny-mythic'
};
function assetUrl(path) {
	if (typeof path !== 'string') throw new Error(`Invalid asset path: ${path}`);
	const url = new URL(path, api);
	if (url.origin !== api || !/^\/api\/v1\/assets\/\d+$/.test(url.pathname))
		throw new Error(`Invalid asset path: ${path}`);
	return url.href;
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
