import type { Picture } from '@sveltejs/enhanced-img';
import sourceIcons from './source-icons.json';
import uiIcons from './ui-icons.json';

const pictures = import.meta.glob<Picture>('../assets/images/**/*.webp', {
	eager: true,
	import: 'default',
	query: { enhanced: true, w: '64;128' }
});

export function image(id: string): Picture {
	const picture = pictures[`../assets/images/${id}.webp`];
	if (!picture) throw new Error(`Unknown image asset "${id}"`);
	return picture;
}

type SourceIcon = string | { default: string; levels: Record<string, string> };
const sources: Readonly<Record<string, SourceIcon>> = sourceIcons;

export function sourceImage(sourceId: string, level?: string): Picture | undefined {
	const icon = sources[sourceId];
	if (!icon) return undefined;
	return image(typeof icon === 'string' ? icon : (icon.levels[level ?? ''] ?? icon.default));
}

export function uiImage(id: keyof typeof uiIcons): Picture {
	return image(uiIcons[id]);
}

export function eggImage(eggId: string): Picture | undefined {
	return pictures[`../assets/images/eggs/${eggId}.webp`];
}
