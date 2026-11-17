/**
 * Linear undo/redo stack with a cursor. It knows nothing about canvases or snapshots,
 * so it can be tested in isolation and reused with any snapshot type.
 *
 * The first entry is the initial state: it can be restored by undo, but never removed by undo.
 */
export class HistoryStack<T> {
	private entries: T[] = [];
	private cursor = -1;
	private readonly limit: number;

	constructor(limit: number) {
		this.limit = Math.max(1, Math.floor(limit));
	}

	get length(): number {
		return this.entries.length;
	}

	/** Index of the current entry, -1 when the stack is empty */
	get step(): number {
		return this.cursor;
	}

	get items(): readonly T[] {
		return this.entries;
	}

	/** Entry under the cursor, undefined when the stack is empty */
	get current(): T | undefined {
		return this.entries[this.cursor];
	}

	get canUndo(): boolean {
		return this.cursor > 0;
	}

	get canRedo(): boolean {
		return this.cursor < this.entries.length - 1;
	}

	/** Appends a new entry after the cursor, dropping the redo branch and the oldest overflow */
	push(item: T): void {
		const next = this.entries.slice(0, this.cursor + 1);
		next.push(item);
		while (next.length > this.limit) {
			next.shift();
		}
		this.entries = next;
		this.cursor = next.length - 1;
	}

	/** Moves one step back and returns the entry to restore, or undefined when impossible */
	undo(): T | undefined {
		if (!this.canUndo) return undefined;
		this.cursor -= 1;
		return this.entries[this.cursor];
	}

	/** Moves one step forward and returns the entry to restore, or undefined when impossible */
	redo(): T | undefined {
		if (!this.canRedo) return undefined;
		this.cursor += 1;
		return this.entries[this.cursor];
	}

	clear(): void {
		this.entries = [];
		this.cursor = -1;
	}

	/**
	 * Replaces the whole stack. An invalid `step` falls back to the last entry;
	 * if the items exceed the limit the oldest ones are dropped and the cursor follows them.
	 */
	restore(items: readonly T[], step: number): void {
		if (items.length === 0) {
			this.clear();
			return;
		}
		const validStep = Number.isInteger(step) && step >= 0 && step < items.length;
		const cursor = validStep ? step : items.length - 1;
		const overflow = Math.max(0, items.length - this.limit);
		this.entries = items.slice(overflow);
		this.cursor = Math.max(0, cursor - overflow);
	}
}
