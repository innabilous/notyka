import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderServiceWorker } from '@/pwa/render-service-worker';

const ORIGIN = 'https://app.test';
const BUILD_ID = 'test-build';

// ---------------------------------------------------------------------------
// Minimal stand-ins for the worker environment (the real worker file is executed unchanged)
// ---------------------------------------------------------------------------

class FakeResponse {
	readonly ok: boolean;
	readonly status: number;
	readonly type: string;

	constructor(
		private readonly body: string,
		options: { status?: number; type?: string } = {},
	) {
		this.status = options.status ?? 200;
		this.ok = this.status >= 200 && this.status < 300;
		this.type = options.type ?? 'basic';
	}

	clone(): FakeResponse {
		return new FakeResponse(this.body, { status: this.status, type: this.type });
	}

	async text(): Promise<string> {
		return this.body;
	}
}

class FakeRequest {
	readonly method = 'GET';
	readonly mode = 'cors';
	readonly headers = { get: (): string | null => null };

	constructor(readonly url: string) {}
}

interface RequestLike {
	method: string;
	url: string;
	mode: string;
	headers: { get(name: string): string | null };
}

function makeRequest(
	url: string,
	options: { method?: string; mode?: string; headers?: Record<string, string> } = {},
): RequestLike {
	const headers = options.headers ?? {};
	return {
		method: options.method ?? 'GET',
		url: url.startsWith('http') ? url : `${ORIGIN}${url}`,
		mode: options.mode ?? 'cors',
		headers: { get: (name) => headers[name] ?? null },
	};
}

function keyOf(input: string | RequestLike): string {
	return typeof input === 'string' ? input : input.url;
}

class FakeCache {
	readonly entries = new Map<string, FakeResponse>();

	async put(input: string | RequestLike, response: FakeResponse): Promise<void> {
		this.entries.set(keyOf(input), response);
	}

	async match(input: string | RequestLike): Promise<FakeResponse | undefined> {
		return this.entries.get(keyOf(input));
	}
}

class FakeCacheStorage {
	readonly stores = new Map<string, FakeCache>();

	async open(name: string): Promise<FakeCache> {
		let store = this.stores.get(name);
		if (!store) {
			store = new FakeCache();
			this.stores.set(name, store);
		}
		return store;
	}

	async match(
		input: string | RequestLike,
		options: { cacheName?: string } = {},
	): Promise<FakeResponse | undefined> {
		const names = options.cacheName ? [options.cacheName] : [...this.stores.keys()];
		for (const name of names) {
			const hit = await this.stores.get(name)?.match(input);
			if (hit) return hit;
		}
		return undefined;
	}

	async keys(): Promise<string[]> {
		return [...this.stores.keys()];
	}

	async delete(name: string): Promise<boolean> {
		return this.stores.delete(name);
	}
}

type Handler = (event: unknown) => void;
type NetworkHandler = (input: string | RequestLike) => Promise<FakeResponse>;

interface Harness {
	caches: FakeCacheStorage;
	network: { handler: NetworkHandler; requested: string[] };
	claim: ReturnType<typeof vi.fn>;
	skipWaiting: ReturnType<typeof vi.fn>;
	getFunction(name: string): (...args: unknown[]) => unknown;
	install(): Promise<void>;
	activate(): Promise<void>;
	fetch(request: RequestLike): Promise<FakeResponse> | null;
	message(data: unknown): void;
	cache(kind: 'static' | 'pages' | 'runtime'): FakeCache;
}

function readTemplate(): string {
	return readFileSync(path.join(process.cwd(), 'src', 'pwa', 'service-worker.js'), 'utf8');
}

function createHarness(): Harness {
	const source = renderServiceWorker(readTemplate(), BUILD_ID);

	const cacheStorage = new FakeCacheStorage();
	const handlers = new Map<string, Handler>();
	const claim = vi.fn(async () => undefined);
	const skipWaiting = vi.fn();
	const network: Harness['network'] = {
		requested: [],
		handler: async () => new FakeResponse('', { status: 404 }),
	};

	const workerSelf = {
		location: { origin: ORIGIN },
		addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
		skipWaiting,
	};

	const sandbox: Record<string, unknown> = {
		self: workerSelf,
		caches: cacheStorage,
		clients: { claim },
		fetch: (input: string | RequestLike) => {
			network.requested.push(typeof input === 'string' ? input : input.url);
			return network.handler(input);
		},
		Request: FakeRequest,
		URL,
		Promise,
		Set,
		setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms),
		clearTimeout: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
	};
	vm.runInNewContext(source, sandbox);

	const dispatch = (type: string, event: Record<string, unknown>) => {
		const handler = handlers.get(type);
		if (!handler) throw new Error(`No ${type} listener registered`);
		handler(event);
	};

	return {
		caches: cacheStorage,
		network,
		claim,
		skipWaiting,
		getFunction(name) {
			const value = sandbox[name];
			if (typeof value !== 'function') throw new Error(`${name} is not a function`);
			return (...args) => value(...args);
		},
		async install() {
			let work: Promise<unknown> = Promise.resolve();
			dispatch('install', { waitUntil: (promise: Promise<unknown>) => (work = promise) });
			await work;
		},
		async activate() {
			let work: Promise<unknown> = Promise.resolve();
			dispatch('activate', { waitUntil: (promise: Promise<unknown>) => (work = promise) });
			await work;
		},
		fetch(request) {
			let response: Promise<FakeResponse> | null = null;
			dispatch('fetch', {
				request,
				respondWith: (promise: Promise<FakeResponse>) => (response = promise),
			});
			return response;
		},
		message(data) {
			dispatch('message', { data });
		},
		cache(kind) {
			const store = cacheStorage.stores.get(`notyka-${kind}-${BUILD_ID}`);
			if (!store) throw new Error(`The ${kind} cache was never opened`);
			return store;
		},
	};
}

const SHELL_HTML = `
<html><head>
<link rel="stylesheet" href="/_next/static/css/app.css"/>
<script src="/_next/static/chunks/main-abc.js" async></script>
<script src="/_next/static/chunks/page-def.js" async></script>
</head><body>
<script>self.__next_f.push([1,"static/chunks/lazy-123.js"])</script>
</body></html>`;

function serveApp(harness: Harness, overrides: Record<string, FakeResponse> = {}): void {
	harness.network.handler = async (input) => {
		const url = new URL(typeof input === 'string' ? input : input.url, ORIGIN);
		const override = overrides[url.pathname];
		if (override) return override;
		if (url.pathname === '/') return new FakeResponse(SHELL_HTML);
		return new FakeResponse(`asset:${url.pathname}`);
	};
}

// ---------------------------------------------------------------------------

describe('renderServiceWorker', () => {
	it('puts the build id into the real template, so each build gets its own caches', () => {
		const script = renderServiceWorker(readTemplate(), 'abc123');
		expect(script).toContain("const BUILD_ID = 'abc123';");
		expect(script).not.toContain('__BUILD_ID__');
	});

	it('refuses a template without exactly one placeholder', () => {
		expect(() => renderServiceWorker('const a = 1;', 'x')).toThrow('exactly once');
		expect(() => renderServiceWorker("'__BUILD_ID__' '__BUILD_ID__'", 'x')).toThrow(
			'exactly once',
		);
	});

	it('refuses a build id that could break out of the string', () => {
		const template = "const BUILD_ID = '__BUILD_ID__';";
		expect(() => renderServiceWorker(template, "x';alert(1);'")).toThrow('Invalid');
		expect(() => renderServiceWorker(template, '')).toThrow('Invalid');
	});
});

describe('extractAssetUrls', () => {
	const extract = (html: string): unknown => createHarness().getFunction('extractAssetUrls')(html);

	it('finds script and stylesheet references and the inline payload chunks', () => {
		expect(extract(SHELL_HTML)).toEqual([
			'/_next/static/css/app.css',
			'/_next/static/chunks/main-abc.js',
			'/_next/static/chunks/page-def.js',
			'/_next/static/chunks/lazy-123.js',
		]);
	});

	it('lists every asset once', () => {
		const html = '<script src="/_next/static/chunks/a.js"></script>"static/chunks/a.js"';
		expect(extract(html)).toEqual(['/_next/static/chunks/a.js']);
	});

	it('finds fonts and media', () => {
		expect(extract('url(/_next/static/media/font.woff2)')).toEqual([
			'/_next/static/media/font.woff2',
		]);
	});

	it('ignores everything else', () => {
		expect(
			extract('<a href="/about">x</a><img src="/logo.png"><script src="https://cdn.test/a.js">'),
		).toEqual([]);
		expect(extract('')).toEqual([]);
	});
});

describe('getStrategy', () => {
	const strategy = (request: RequestLike): unknown =>
		createHarness().getFunction('getStrategy')(request, ORIGIN);

	it('serves immutable build assets cache first', () => {
		expect(strategy(makeRequest('/_next/static/chunks/a.js'))).toBe('cache-first');
	});

	it('serves page navigations network first', () => {
		expect(strategy(makeRequest('/', { mode: 'navigate' }))).toBe('network-first');
	});

	it('revalidates other same-origin GET requests', () => {
		expect(strategy(makeRequest('/pwa-icons/192'))).toBe('stale-while-revalidate');
		expect(strategy(makeRequest('/manifest.webmanifest'))).toBe('stale-while-revalidate');
	});

	it('leaves non-GET requests alone', () => {
		expect(strategy(makeRequest('/', { method: 'POST' }))).toBe('bypass');
	});

	it('leaves other origins alone', () => {
		expect(strategy(makeRequest('https://cdn.example.com/lib.js'))).toBe('bypass');
	});

	it('leaves router payloads and the worker script alone', () => {
		expect(strategy(makeRequest('/', { headers: { RSC: '1' } }))).toBe('bypass');
		expect(strategy(makeRequest('/?_rsc=abc'))).toBe('bypass');
		expect(strategy(makeRequest('/sw.js'))).toBe('bypass');
	});
});

describe('install', () => {
	it('caches the shell, the assets it references and the manifest files', async () => {
		const harness = createHarness();
		serveApp(harness);

		await harness.install();

		expect(harness.cache('pages').entries.has(`${ORIGIN}/`)).toBe(true);
		const staticUrls = [...harness.cache('static').entries.keys()];
		expect(staticUrls).toEqual(
			expect.arrayContaining([
				`${ORIGIN}/_next/static/css/app.css`,
				`${ORIGIN}/_next/static/chunks/main-abc.js`,
				`${ORIGIN}/_next/static/chunks/page-def.js`,
				`${ORIGIN}/_next/static/chunks/lazy-123.js`,
			]),
		);
		const runtimeUrls = [...harness.cache('runtime').entries.keys()];
		expect(runtimeUrls).toEqual(
			expect.arrayContaining([
				`${ORIGIN}/manifest.webmanifest`,
				`${ORIGIN}/pwa-icons/192`,
				`${ORIGIN}/pwa-icons/512`,
			]),
		);
	});

	it('still installs when one asset cannot be fetched', async () => {
		const harness = createHarness();
		serveApp(harness, {
			'/_next/static/chunks/page-def.js': new FakeResponse('', { status: 500 }),
		});

		await expect(harness.install()).resolves.toBeUndefined();

		const staticUrls = [...harness.cache('static').entries.keys()];
		expect(staticUrls).toContain(`${ORIGIN}/_next/static/chunks/main-abc.js`);
		expect(staticUrls).not.toContain(`${ORIGIN}/_next/static/chunks/page-def.js`);
	});

	it('fails when the shell itself cannot be fetched, so a broken worker is not activated', async () => {
		const harness = createHarness();
		harness.network.handler = async () => {
			throw new Error('offline');
		};
		await expect(harness.install()).rejects.toThrow();
	});

	it('does not skip waiting on its own', async () => {
		const harness = createHarness();
		serveApp(harness);
		await harness.install();
		expect(harness.skipWaiting).not.toHaveBeenCalled();
	});
});

describe('activate', () => {
	it('removes caches of older builds only and claims the open pages', async () => {
		const harness = createHarness();
		await harness.caches.open('notyka-static-old');
		await harness.caches.open('notyka-pages-old');
		await harness.caches.open(`notyka-static-${BUILD_ID}`);
		await harness.caches.open('someone-elses-cache');

		await harness.activate();

		expect([...harness.caches.stores.keys()].sort()).toEqual([
			`notyka-static-${BUILD_ID}`,
			'someone-elses-cache',
		]);
		expect(harness.claim).toHaveBeenCalledTimes(1);
	});
});

describe('message', () => {
	it('applies a waiting update on request', () => {
		const harness = createHarness();
		harness.message({ type: 'SKIP_WAITING' });
		expect(harness.skipWaiting).toHaveBeenCalledTimes(1);
	});

	it('ignores other messages', () => {
		const harness = createHarness();
		harness.message({ type: 'SOMETHING_ELSE' });
		harness.message(null);
		expect(harness.skipWaiting).not.toHaveBeenCalled();
	});
});

describe('fetch: bypassed requests', () => {
	it('does not respond, so the browser handles them', () => {
		const harness = createHarness();
		expect(harness.fetch(makeRequest('/api/save', { method: 'POST' }))).toBeNull();
		expect(harness.fetch(makeRequest('https://cdn.example.com/x.js'))).toBeNull();
		expect(harness.fetch(makeRequest('/?_rsc=1'))).toBeNull();
	});
});

describe('fetch: build assets (cache first)', () => {
	it('answers from the cache without touching the network', async () => {
		const harness = createHarness();
		serveApp(harness);
		await harness.install();
		harness.network.requested.length = 0;

		const response = await harness.fetch(makeRequest('/_next/static/chunks/main-abc.js'));

		expect(await response?.text()).toBe('asset:/_next/static/chunks/main-abc.js');
		expect(harness.network.requested).toEqual([]);
	});

	it('fetches and remembers an asset that was not precached', async () => {
		const harness = createHarness();
		serveApp(harness);
		await harness.install();

		await harness.fetch(makeRequest('/_next/static/chunks/other.js'));
		harness.network.requested.length = 0;
		const again = await harness.fetch(makeRequest('/_next/static/chunks/other.js'));

		expect(await again?.text()).toBe('asset:/_next/static/chunks/other.js');
		expect(harness.network.requested).toEqual([]);
	});

	it('does not cache a failed response', async () => {
		const harness = createHarness();
		serveApp(harness, { '/_next/static/chunks/bad.js': new FakeResponse('', { status: 500 }) });
		await harness.install();

		await harness.fetch(makeRequest('/_next/static/chunks/bad.js'));

		expect(harness.cache('static').entries.has(`${ORIGIN}/_next/static/chunks/bad.js`)).toBe(
			false,
		);
	});
});

describe('fetch: navigation (network first)', () => {
	it('shows the fresh page when online and updates the cached shell', async () => {
		const harness = createHarness();
		serveApp(harness);
		await harness.install();
		serveApp(harness, { '/': new FakeResponse('<html>new version</html>') });

		const response = await harness.fetch(makeRequest('/', { mode: 'navigate' }));

		expect(await response?.text()).toBe('<html>new version</html>');
		const cached = await harness.cache('pages').match(`${ORIGIN}/`);
		expect(await cached?.text()).toBe('<html>new version</html>');
	});

	it('falls back to the cached shell when offline', async () => {
		const harness = createHarness();
		serveApp(harness);
		await harness.install();
		harness.network.handler = async () => {
			throw new TypeError('Failed to fetch');
		};

		const response = await harness.fetch(makeRequest('/', { mode: 'navigate' }));

		expect(await response?.text()).toBe(SHELL_HTML);
	});

	it('serves the shell for any path of the single page app when offline', async () => {
		const harness = createHarness();
		serveApp(harness);
		await harness.install();
		harness.network.handler = async () => {
			throw new TypeError('Failed to fetch');
		};

		const response = await harness.fetch(
			makeRequest('/some/other/route?x=1', { mode: 'navigate' }),
		);

		expect(await response?.text()).toBe(SHELL_HTML);
	});

	it('does not replace the cached shell with an error page', async () => {
		const harness = createHarness();
		serveApp(harness);
		await harness.install();
		serveApp(harness, { '/': new FakeResponse('<html>oops</html>', { status: 500 }) });

		await harness.fetch(makeRequest('/', { mode: 'navigate' }));

		const cached = await harness.cache('pages').match(`${ORIGIN}/`);
		expect(await cached?.text()).toBe(SHELL_HTML);
	});

	describe('slow network', () => {
		beforeEach(() => {
			vi.useFakeTimers();
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it('gives up waiting after a few seconds when a cached shell exists', async () => {
			const harness = createHarness();
			serveApp(harness);
			const installing = harness.install();
			await vi.advanceTimersByTimeAsync(0);
			await installing;
			harness.network.handler = () => new Promise<FakeResponse>(() => undefined);

			const pending = harness.fetch(makeRequest('/', { mode: 'navigate' }));
			await vi.advanceTimersByTimeAsync(3000);

			expect(await (await pending)?.text()).toBe(SHELL_HTML);
		});
	});

	it('shows the network error on the very first visit when nothing is cached', async () => {
		const harness = createHarness();
		harness.network.handler = async () => {
			throw new TypeError('Failed to fetch');
		};

		await expect(harness.fetch(makeRequest('/', { mode: 'navigate' }))).rejects.toThrow(
			'Failed to fetch',
		);
	});
});

describe('fetch: other files (stale while revalidate)', () => {
	it('answers from the cache and refreshes it in the background', async () => {
		const harness = createHarness();
		serveApp(harness);
		await harness.install();
		serveApp(harness, { '/pwa-icons/192': new FakeResponse('new icon') });

		const response = await harness.fetch(makeRequest('/pwa-icons/192'));
		expect(await response?.text()).toBe('asset:/pwa-icons/192');

		await Promise.resolve();
		await Promise.resolve();
		const refreshed = await harness.cache('runtime').match(`${ORIGIN}/pwa-icons/192`);
		expect(await refreshed?.text()).toBe('new icon');
	});

	it('fetches from the network when nothing is cached yet', async () => {
		const harness = createHarness();
		serveApp(harness);
		await harness.install();

		const response = await harness.fetch(makeRequest('/icon'));

		expect(await response?.text()).toBe('asset:/icon');
		expect(harness.cache('runtime').entries.has(`${ORIGIN}/icon`)).toBe(true);
	});

	it('keeps serving the cached copy when offline', async () => {
		const harness = createHarness();
		serveApp(harness);
		await harness.install();
		harness.network.handler = async () => {
			throw new TypeError('Failed to fetch');
		};

		const response = await harness.fetch(makeRequest('/manifest.webmanifest'));

		expect(await response?.text()).toBe('asset:/manifest.webmanifest');
	});

	it('fails when offline and nothing is cached', async () => {
		const harness = createHarness();
		harness.network.handler = async () => {
			throw new TypeError('Failed to fetch');
		};

		await expect(harness.fetch(makeRequest('/never-seen.png'))).rejects.toThrow(
			'Failed to fetch',
		);
	});
});
