import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const roots = [
	fileURLToPath(new URL('../static/images/', import.meta.url)),
	fileURLToPath(new URL('../src/lib/assets/images/', import.meta.url))
];

export async function optimizeImages(directories = roots) {
	let count = 0;
	let before = 0;
	let after = 0;
	for (const directory of directories) {
		const entries = await readdir(directory, { recursive: true, withFileTypes: true });
		for (const entry of entries) {
			if (!entry.isFile() || !/\.(png|webp)$/i.test(entry.name)) continue;
			const source = join(entry.parentPath, entry.name);
			const isPng = /\.png$/i.test(entry.name);
			const destination = isPng ? source.replace(/\.png$/i, '.webp') : source;
			const input = await readFile(source);
			const originalMetadata = await sharp(input).metadata();
			if (!isPng && originalMetadata.width === 128 && originalMetadata.height === 128) continue;
			const output = await sharp(input)
				.resize(128, 128, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
				.webp({ quality: 80, alphaQuality: 90 })
				.toBuffer();
			if (isPng) {
				await writeFile(destination, output, { flag: 'wx' });
				const saved = await readFile(destination);
				assert.deepEqual(saved, output);
				const metadata = await sharp(saved).metadata();
				assert.equal(metadata.format, 'webp');
				assert.equal(metadata.width, 128);
				assert.equal(metadata.height, 128);
				await unlink(source);
			} else {
				const temporary = `${source}.${randomUUID()}.tmp`;
				await writeFile(temporary, output, { flag: 'wx' });
				try {
					const saved = await readFile(temporary);
					assert.deepEqual(saved, output);
					const metadata = await sharp(saved).metadata();
					assert.equal(metadata.format, 'webp');
					assert.equal(metadata.width, 128);
					assert.equal(metadata.height, 128);
					await rename(temporary, source);
				} finally {
					await rm(temporary, { force: true });
				}
			}
			count++;
			before += input.length;
			after += output.length;
		}
	}
	return { count, before, after };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const { count, before, after } = await optimizeImages();
	console.log(`Optimized ${count} images to 128x128 WebP (${before} -> ${after} bytes).`);
}
