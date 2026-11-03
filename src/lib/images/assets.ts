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

export function levelImage(sourceId: string, level: string): Picture | undefined {
	const icon = sources[sourceId];
	const id = typeof icon === 'object' ? icon.levels[level] : undefined;
	return id ? image(id) : undefined;
}

export function uiImage(id: keyof typeof uiIcons): Picture {
	return image(uiIcons[id]);
}

export function categoryImage(category: string): Picture | undefined {
	return category in uiIcons ? uiImage(category as keyof typeof uiIcons) : undefined;
}

export function eggImage(eggId: string): Picture | undefined {
	return pictures[`../assets/images/eggs/${eggId}.webp`];
}

export function worldImage(worldId: string): Picture | undefined {
	return pictures[`../assets/images/icons/worlds/${worldId}.webp`];
}
