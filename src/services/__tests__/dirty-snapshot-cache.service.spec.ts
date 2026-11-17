import { describe, expect, it, vi } from 'vitest';
import { DirtySnapshotCache } from '@/services/dirty-snapshot-cache.service';

describe('DirtySnapshotCache', () => {
	it('creates a snapshot on first resolve and reuses it while the key is clean', () => {
		const cache = new DirtySnapshotCache<object, string>();
		const key = {};
		const create = vi.fn(() => 'snapshot');

		expect(cache.resolve(key, create)).toBe('snapshot');
		expect(cache.resolve(key, create)).toBe('snapshot');
		expect(create).toHaveBeenCalledTimes(1);
	});

	it('passes the key to the factory', () => {
		const cache = new DirtySnapshotCache<{ id: string }, string>();
		expect(cache.resolve({ id: 'layer-1' }, (k) => `snap-${k.id}`)).toBe('snap-layer-1');
	});

	it('recreates the snapshot after the key was marked dirty', () => {
		const cache = new DirtySnapshotCache<object, number>();
		const key = {};
		let counter = 0;
		const create = () => ++counter;

		expect(cache.resolve(key, create)).toBe(1);
		cache.markDirty(key);
		expect(cache.resolve(key, create)).toBe(2);
		expect(cache.resolve(key, create)).toBe(2);
	});

	it('tracks keys independently', () => {
		const cache = new DirtySnapshotCache<object, string>();
		const a = {};
		const b = {};
		cache.resolve(a, () => 'a1');
		cache.resolve(b, () => 'b1');

		cache.markDirty(a);

		expect(cache.resolve(a, () => 'a2')).toBe('a2');
		expect(cache.resolve(b, () => 'b2')).toBe('b1');
	});

	it('handles several dirty marks as one outdated snapshot', () => {
		const cache = new DirtySnapshotCache<object, string>();
		const key = {};
		cache.resolve(key, () => 'old');
		cache.markDirty(key);
		cache.markDirty(key);
		cache.markDirty(key);

		const create = vi.fn(() => 'new');
		expect(cache.resolve(key, create)).toBe('new');
		expect(cache.resolve(key, create)).toBe('new');
		expect(create).toHaveBeenCalledTimes(1);
	});

	it('uses a seeded snapshot without calling the factory', () => {
		const cache = new DirtySnapshotCache<object, string>();
		const key = {};
		const create = vi.fn(() => 'created');

		cache.seed(key, 'restored');

		expect(cache.resolve(key, create)).toBe('restored');
		expect(create).not.toHaveBeenCalled();
	});

	it('drops a seeded snapshot once the key becomes dirty', () => {
		const cache = new DirtySnapshotCache<object, string>();
		const key = {};
		cache.seed(key, 'restored');
		cache.markDirty(key);

		expect(cache.resolve(key, () => 'fresh')).toBe('fresh');
	});

	it('can cache falsy snapshot values', () => {
		const cache = new DirtySnapshotCache<object, number>();
		const key = {};
		const create = vi.fn(() => 0);

		expect(cache.resolve(key, create)).toBe(0);
		expect(cache.resolve(key, create)).toBe(0);
		expect(create).toHaveBeenCalledTimes(1);
	});
});
