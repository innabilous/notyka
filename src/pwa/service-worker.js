/* global self, caches, clients, fetch, setTimeout, clearTimeout */

/*
 * Notyka service worker: lets the installed app open and work without a network.
 *
 * This file is a template. `app/sw.js/route.ts` serves it with the build id placeholder below replaced
 * by the id of the current build, so every deploy produces a new worker and its own caches.
 *
 * Strategies:
 *  - /_next/static/*  hashed and immutable      -> cache first
 *  - page navigations                           -> network first, cached shell when offline or slow
 *  - everything else on this origin (GET)       -> stale while revalidate
 *  - other methods, other origins, RSC requests -> not touched
 *
 * The page data (projects, settings) lives in IndexedDB / localStorage, so only the code needs caching.
 */

const BUILD_ID = '__BUILD_ID__';
const CACHE_PREFIX = 'notyka-';
const STATIC_CACHE = `${CACHE_PREFIX}static-${BUILD_ID}`;
const PAGES_CACHE = `${CACHE_PREFIX}pages-${BUILD_ID}`;
const RUNTIME_CACHE = `${CACHE_PREFIX}runtime-${BUILD_ID}`;
const CURRENT_CACHES = [STATIC_CACHE, PAGES_CACHE, RUNTIME_CACHE];

const SHELL_URL = '/';
const EXTRA_PRECACHE_URLS = ['/manifest.webmanifest', '/pwa-icons/192', '/pwa-icons/512'];
// With a cached shell, a slow network should not keep the user waiting for the page
const NAVIGATION_TIMEOUT_MS = 3000;

const STRATEGY = {
	BYPASS: 'bypass',
	CACHE_FIRST: 'cache-first',
	NETWORK_FIRST: 'network-first',
	STALE_WHILE_REVALIDATE: 'stale-while-revalidate',
};

/** Build assets referenced by the page HTML (script tags and the inline Next.js payload) */
function extractAssetUrls(html) {
	const found = new Set();
	const pattern =
		/(?:\/_next\/)?(static\/(?:chunks|css|media)\/[A-Za-z0-9_\-.%~/]+?\.(?:js|css|woff2?))/g;
	let match = pattern.exec(html);
	while (match !== null) {
		found.add(`/_next/${match[1]}`);
		match = pattern.exec(html);
	}
	return [...found];
}

/** Decides how a request is handled; see the strategy table above */
function getStrategy(request, origin) {
	if (request.method !== 'GET') return STRATEGY.BYPASS;

	const url = new URL(request.url);
	if (url.origin !== origin) return STRATEGY.BYPASS;
	if (url.pathname === '/sw.js') return STRATEGY.BYPASS;
	// Router prefetches and server component payloads must always come from the server
	if (request.headers.get('RSC') !== null || url.searchParams.has('_rsc')) return STRATEGY.BYPASS;

	if (url.pathname.startsWith('/_next/static/')) return STRATEGY.CACHE_FIRST;
	if (request.mode === 'navigate') return STRATEGY.NETWORK_FIRST;
	return STRATEGY.STALE_WHILE_REVALIDATE;
}

function isCacheable(response) {
	return response.ok && response.type === 'basic';
}

async function putSafely(cacheName, request, response) {
	if (!isCacheable(response)) return;
	const cache = await caches.open(cacheName);
	await cache.put(request, response);
}

function fetchWithTimeout(request, timeoutMs) {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error('Navigation timed out')), timeoutMs);
		fetch(request).then(
			(response) => {
				clearTimeout(timer);
				resolve(response);
			},
			(error) => {
				clearTimeout(timer);
				reject(error);
			},
		);
	});
}

// The app is a single page, so every navigation shares one cached shell keyed by its path
function pageKey(request) {
	return new URL(new URL(request.url).pathname, self.location.origin).href;
}

async function cacheFirst(request) {
	const cached = await caches.match(request, { cacheName: STATIC_CACHE });
	if (cached) return cached;
	const response = await fetch(request);
	await putSafely(STATIC_CACHE, request, response.clone());
	return response;
}

async function networkFirst(request) {
	const cache = await caches.open(PAGES_CACHE);
	const key = pageKey(request);
	const fallback =
		(await cache.match(key)) ??
		(await cache.match(new URL(SHELL_URL, self.location.origin).href));

	try {
		const response = fallback
			? await fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS)
			: await fetch(request);
		if (isCacheable(response)) await cache.put(key, response.clone());
		return response;
	} catch (error) {
		if (fallback) return fallback;
		throw error;
	}
}

async function staleWhileRevalidate(request) {
	const cached = await caches.match(request, { cacheName: RUNTIME_CACHE });
	const refresh = fetch(request).then(async (response) => {
		await putSafely(RUNTIME_CACHE, request, response.clone());
		return response;
	});
	if (cached) {
		// The cached copy answers now; the refresh only updates the cache for next time
		refresh.catch(() => undefined);
		return cached;
	}
	return refresh;
}

async function precache() {
	const shellResponse = await fetch(SHELL_URL, { cache: 'reload' });
	if (!isCacheable(shellResponse)) throw new Error('The app shell could not be fetched');

	const pages = await caches.open(PAGES_CACHE);
	await pages.put(new URL(SHELL_URL, self.location.origin).href, shellResponse.clone());

	const html = await shellResponse.text();
	const assets = extractAssetUrls(html);
	// A missing asset must not fail the whole install: the runtime cache fills the gaps
	await Promise.all(
		assets.map(async (url) => {
			try {
				const response = await fetch(url);
				await putSafely(
					STATIC_CACHE,
					new Request(new URL(url, self.location.origin).href),
					response,
				);
			} catch {
				// Ignored on purpose
			}
		}),
	);
	await Promise.all(
		EXTRA_PRECACHE_URLS.map(async (url) => {
			try {
				const response = await fetch(url);
				await putSafely(
					RUNTIME_CACHE,
					new Request(new URL(url, self.location.origin).href),
					response,
				);
			} catch {
				// Ignored on purpose
			}
		}),
	);
}

async function removeOldCaches() {
	const names = await caches.keys();
	await Promise.all(
		names
			.filter((name) => name.startsWith(CACHE_PREFIX) && !CURRENT_CACHES.includes(name))
			.map((name) => caches.delete(name)),
	);
}

//! Нова версія НЕ викликає skipWaiting сама: відкрита вкладка ще працює зі старими чанками, і підміна
//! кешу посеред сесії зламала б її. Новий worker активується, коли всі вкладки закриті
self.addEventListener('install', (event) => {
	event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
	event.waitUntil(removeOldCaches().then(() => clients.claim()));
});

self.addEventListener('fetch', (event) => {
	const strategy = getStrategy(event.request, self.location.origin);
	if (strategy === STRATEGY.BYPASS) return;

	if (strategy === STRATEGY.CACHE_FIRST) {
		event.respondWith(cacheFirst(event.request));
	} else if (strategy === STRATEGY.NETWORK_FIRST) {
		event.respondWith(networkFirst(event.request));
	} else {
		event.respondWith(staleWhileRevalidate(event.request));
	}
});

// Lets the page apply a waiting update on request (used by a future "new version" prompt)
self.addEventListener('message', (event) => {
	if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
