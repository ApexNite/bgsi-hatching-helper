const UPSTREAM = 'https://bgsi.io/api/v1';
const ALLOWED_PATH = /^\/players(\/\d+)?\/?$/;
const CORS = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Methods': 'GET, OPTIONS',
	'Access-Control-Allow-Headers': 'Accept',
	'Access-Control-Max-Age': '86400'
};

export default {
	/** @param {Request} request */
	async fetch(request) {
		if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
		if (request.method !== 'GET')
			return new Response('Method not allowed', { status: 405, headers: CORS });

		const url = new URL(request.url);
		if (!ALLOWED_PATH.test(url.pathname))
			return new Response('Not found', { status: 404, headers: CORS });

		const upstream = await fetch(`${UPSTREAM}${url.pathname}${url.search}`, {
			headers: { accept: 'application/json' }
		});
		const response = new Response(upstream.body, upstream);
		for (const [key, value] of Object.entries(CORS)) response.headers.set(key, value);
		return response;
	}
};
