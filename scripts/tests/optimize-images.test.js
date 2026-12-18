import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { optimizeImages } from '../optimize-images.js';

async function fixture(t) {
	const directory = await mkdtemp(join(tmpdir(), 'bgsi-images-'));
	t.after(() => rm(directory, { recursive: true, force: true }));
	return directory;
}

function png(width, height) {
	return sharp({
		create: { width, height, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } }
	})
		.png()
		.toBuffer();
}

test('converts both roots recursively, preserves transparency, and is idempotent', async (t) => {
	const directory = await fixture(t);
	const roots = [join(directory, 'static'), join(directory, 'assets')];
	for (const root of roots) {
		await mkdir(join(root, 'nested'), { recursive: true });
		await writeFile(join(root, 'nested', 'square.png'), await png(256, 256));
		await writeFile(join(root, 'wide.PNG'), await png(256, 128));
		await writeFile(join(root, 'keep.txt'), 'unchanged');
	}
	const result = await optimizeImages(roots);
	assert.equal(result.count, 4);
	assert.ok(result.after < result.before);
	for (const root of roots) {
		assert.deepEqual((await readdir(root)).sort(), ['keep.txt', 'nested', 'wide.webp']);
		assert.deepEqual(await readdir(join(root, 'nested')), ['square.webp']);
		const square = await sharp(await readFile(join(root, 'nested', 'square.webp'))).metadata();
		assert.equal(square.format, 'webp');
		assert.equal(square.width, 128);
		assert.equal(square.height, 128);
		const { data, info } = await sharp(await readFile(join(root, 'wide.webp')))
			.ensureAlpha()
			.raw()
			.toBuffer({ resolveWithObject: true });
		assert.equal(info.width, 128);
		assert.equal(info.height, 128);
		assert.equal(data[3], 0);
		assert.equal(data[(64 * 128 + 64) * 4 + 3], 255);
		assert.equal(await readFile(join(root, 'keep.txt'), 'utf8'), 'unchanged');
	}
	assert.deepEqual(await optimizeImages(roots), { count: 0, before: 0, after: 0 });
});

test('refuses to overwrite an existing WebP and retains the PNG', async (t) => {
	const directory = await fixture(t);
	const input = await png(256, 256);
	await writeFile(join(directory, 'pet.png'), input);
	await writeFile(join(directory, 'pet.webp'), 'existing');
	await assert.rejects(optimizeImages([directory]), { code: 'EEXIST' });
	assert.deepEqual(await readFile(join(directory, 'pet.png')), input);
	assert.equal(await readFile(join(directory, 'pet.webp'), 'utf8'), 'existing');
});

test('retains invalid PNGs and reports conversion errors', async (t) => {
	const directory = await fixture(t);
	await writeFile(join(directory, 'broken.png'), 'invalid');
	await assert.rejects(optimizeImages([directory]), /unsupported image format/i);
	assert.deepEqual(await readdir(directory), ['broken.png']);
});

test('resizes existing WebPs to 128x128 and skips correctly sized images', async (t) => {
	const directory = await fixture(t);
	await writeFile(
		join(directory, 'large.webp'),
		await png(256, 128).then((image) => sharp(image).webp().toBuffer())
	);
	await writeFile(
		join(directory, 'square.webp'),
		await png(128, 128).then((image) => sharp(image).webp().toBuffer())
	);

	assert.equal((await optimizeImages([directory])).count, 1);
	for (const name of ['large.webp', 'square.webp']) {
		const { width, height } = await sharp(await readFile(join(directory, name))).metadata();
		assert.equal(width, 128);
		assert.equal(height, 128);
	}
	assert.deepEqual(await optimizeImages([directory]), { count: 0, before: 0, after: 0 });
});
