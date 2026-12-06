import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../calc';
import { eggImage, image, sourceImage, uiImage } from '../assets';
import sourceIcons from '../source-icons.json';
import uiIcons from '../ui-icons.json';

const root = new URL('../../assets/images/', import.meta.url);
const files = readdirSync(root, { recursive: true })
	.map(String)
	.map((file) => file.replace(/\\/g, '/'))
	.filter((file) => file.endsWith('.webp'));

describe('bundled images', () => {
	it('enhances every optimized asset with 64px and 128px WebP sources', () => {
		expect(files.length).toBeGreaterThan(0);
		for (const file of files) {
			const picture = image(file.replace(/\.webp$/, ''));
			expect(picture.img.w).toBe(128);
			expect(picture.img.h).toBe(128);
			expect(picture.sources.webp).toContain('64w');
			expect(picture.sources.webp).toContain('128w');
		}
	});

	it('resolves every configured source icon and validates its entity and level associations', () => {
		const sources = new Map(loadGameData().sources.map((source) => [source.id, source]));
		for (const [id, icon] of Object.entries(sourceIcons)) {
			expect(sources.has(id)).toBe(true);
			expect(sourceImage(id)).toBe(image(typeof icon === 'string' ? icon : icon.default));
			if (typeof icon === 'string') continue;
			const levels = new Set(sources.get(id)?.levels?.map((level) => level.id));
			for (const [level, asset] of Object.entries(icon.levels)) {
				expect(levels.has(level)).toBe(true);
				expect(sourceImage(id, level)).toBe(image(asset));
			}
		}
	});

	it('uses representative icons when level-specific art is unavailable', () => {
		expect(sourceImage('aurora-elixir')).toBe(image('items/event-potions/aurora-elixir-iv'));
		expect(sourceImage('lucky-potion', 'evolved')).toBe(image('items/potions/lucky-evolved'));
		expect(sourceImage('lucky-potion', 'i')).not.toBe(sourceImage('lucky-potion', 'infinity'));
		expect(sourceImage('luck-rune', 'iii')).toBe(image('items/runes/luck-iii'));
		expect(sourceImage('unmapped-source')).toBeUndefined();
	});

	it('resolves every UI icon and egg by its canonical id', () => {
		for (const id of Object.keys(uiIcons)) {
			expect(uiImage(id as keyof typeof uiIcons)).toBeDefined();
		}
		for (const egg of loadGameData().eggs) {
			expect(egg.disabled).toBeUndefined();
			expect(eggImage(egg.id)).toBeDefined();
		}
		expect(eggImage('unmapped-egg')).toBeUndefined();
	});

	it('does not retain assets for removed eggs or elixirs', () => {
		for (const id of [
			'skelly-egg',
			'vampire-egg',
			'creaking-egg',
			'luminant-egg',
			'super-halloween-egg',
			'wintery-egg',
			'admin-shadow-egg',
			'admin-diy-egg',
			'thanksgiving-egg'
		]) {
			expect(eggImage(id)).toBeUndefined();
		}
		expect(sourceImage('sinister-elixir')).toBeUndefined();
		expect(sourceImage('sinister-infinity-elixir')).toBeUndefined();
	});

	it('keeps every asset associated with a mapping or naming convention', () => {
		const references = new Set<string>(Object.values(uiIcons));
		for (const icon of Object.values(sourceIcons)) {
			if (typeof icon === 'string') references.add(icon);
			else {
				references.add(icon.default);
				for (const asset of Object.values(icon.levels)) references.add(asset);
			}
		}
		const data = loadGameData();
		for (const egg of data.eggs) references.add(`eggs/${egg.id}`);
		for (const world of data.worlds) references.add(`icons/worlds/${world.id}`);
		for (const source of data.sources.filter((source) => source.category === 'milestones')) {
			for (const level of source.levels ?? [])
				references.add(`icons/milestones/${level.id.split('-')[0]}`);
		}
		expect(files.filter((file) => !references.has(file.replace(/\.webp$/, '')))).toEqual([]);
	});

	it('does not retain duplicate asset files or unconverted PNGs', () => {
		const hashes = files.map((file) =>
			createHash('sha256')
				.update(readFileSync(new URL(file, root)))
				.digest('hex')
		);
		expect(new Set(hashes).size).toBe(files.length);
		expect(
			readdirSync(root, { recursive: true }).filter((file) => String(file).endsWith('.png'))
		).toEqual([]);
	});

	it('reports broken mapped asset names rather than hiding them', () => {
		expect(() => image('icons/missing')).toThrow('Unknown image asset "icons/missing"');
	});
});
