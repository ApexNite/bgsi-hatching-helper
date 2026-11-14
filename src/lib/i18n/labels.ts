import { m } from '#lib/paraglide/messages.js';

export type LabelKind = 'stat' | 'variant' | 'rarity' | 'category' | 'data_label';

const messages = m as unknown as Record<string, (() => string) | undefined>;

export function messageKey(kind: LabelKind, id: string): string {
	const snake = id
		.replace(/([a-z0-9])([A-Z])/g, '$1_$2')
		.replace(/[^a-zA-Z0-9]+/g, '_')
		.replace(/^_|_$/g, '')
		.toLowerCase();
	return `${kind}_${snake}`;
}

export function label(kind: LabelKind, id: string, fallback = id): string {
	return messages[messageKey(kind, id)]?.() ?? fallback;
}
