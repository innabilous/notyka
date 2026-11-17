/**
 * Caches an expensive snapshot per object and recreates it only after the object was marked dirty.
 *
 * Used for canvas layers: encoding a layer to PNG is costly, so a layer that was not drawn on
 * since the previous history step reuses the previous snapshot. Keys are held weakly, so
 * discarded canvases do not leak.
 */
export class DirtySnapshotCache<K extends WeakKey, V> {
	private readonly revisions = new WeakMap<K, number>();
	private readonly snapshots = new WeakMap<K, { revision: number; value: V }>();

	/** Declares that the content of `key` changed and its cached snapshot is outdated */
	markDirty(key: K): void {
		this.revisions.set(key, this.revisionOf(key) + 1);
	}

	/** Returns the cached snapshot when it is still valid, otherwise creates and caches a new one */
	resolve(key: K, create: (key: K) => V): V {
		const revision = this.revisionOf(key);
		const hit = this.snapshots.get(key);
		if (hit && hit.revision === revision) return hit.value;

		const value = create(key);
		this.snapshots.set(key, { revision, value });
		return value;
	}

	/** Registers a snapshot known to match the current content of `key` (e.g. after restoring it) */
	seed(key: K, value: V): void {
		this.snapshots.set(key, { revision: this.revisionOf(key), value });
	}

	private revisionOf(key: K): number {
		return this.revisions.get(key) ?? 0;
	}
}
