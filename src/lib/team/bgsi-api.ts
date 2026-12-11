import type { RawInventory } from './inventory';

export const DEFAULT_BGSI_API_BASE = '/bgsi-api';

export interface BgsiProfile {
	user_id: number;
	username: string;
	display_name?: string | null;
	avatar_url?: string | null;
}

export interface BgsiPlayer {
	profile: BgsiProfile;
	inventory: null | { observed_at?: string | number | null; data?: RawInventory | null };
}

export type BgsiErrorCode = 'not-found' | 'network' | 'http';

export class BgsiApiError extends Error {
	constructor(
		readonly code: BgsiErrorCode,
		readonly query: string,
		message: string = code
	) {
		super(message);
	}
}

export interface BgsiApiOptions {
	base?: string;
	fetch?: typeof fetch;
}

async function getJson(url: string, query: string, opts: BgsiApiOptions): Promise<unknown> {
	let res: Response;
	try {
		res = await (opts.fetch ?? fetch)(url, { headers: { accept: 'application/json' } });
	} catch (e) {
		throw new BgsiApiError('network', query, String(e));
	}
	if (res.status === 404) throw new BgsiApiError('not-found', query);
	if (!res.ok) throw new BgsiApiError('http', query, `HTTP ${res.status}`);
	return res.json();
}

export async function resolveUserId(query: string, opts: BgsiApiOptions = {}): Promise<number> {
	const trimmed = query.trim();
	if (/^\d+$/.test(trimmed)) return Number(trimmed);
	const base = (opts.base ?? DEFAULT_BGSI_API_BASE).replace(/\/$/, '');
	const url = `${base}/players?q=${encodeURIComponent(trimmed)}&include_pet_counts=false`;
	const body = (await getJson(url, trimmed, opts)) as {
		items?: { user_id: number; username: string }[];
	};
	const match = body.items?.find((p) => p.username.toLowerCase() === trimmed.toLowerCase());
	if (!match) throw new BgsiApiError('not-found', trimmed);
	return match.user_id;
}

export async function fetchPlayer(query: string, opts: BgsiApiOptions = {}): Promise<BgsiPlayer> {
	const id = await resolveUserId(query, opts);
	const base = (opts.base ?? DEFAULT_BGSI_API_BASE).replace(/\/$/, '');
	return (await getJson(`${base}/players/${id}`, query.trim(), opts)) as BgsiPlayer;
}
