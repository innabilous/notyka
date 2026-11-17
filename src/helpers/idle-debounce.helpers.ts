/**
 * Runs the callback when the browser is idle, but no later than `timeoutMs`.
 * Falls back to a plain timeout where `requestIdleCallback` is missing (Safari).
 * Returns a function that cancels the pending run.
 */
export function scheduleIdle(callback: () => void, timeoutMs: number): () => void {
	if (typeof requestIdleCallback === 'function') {
		const handle = requestIdleCallback(() => callback(), { timeout: timeoutMs });
		return () => cancelIdleCallback(handle);
	}
	const handle = setTimeout(callback, 0);
	return () => clearTimeout(handle);
}

export interface IdleDebounce {
	/** (Re)starts the wait; every call postpones the task */
	schedule(): void;
	/** Runs the task right now if one is waiting. Returns whether it ran */
	flush(): boolean;
	/** Drops the waiting task without running it */
	cancel(): void;
	readonly pending: boolean;
}

/**
 * Debounce that also waits for an idle moment, so heavy work (saving a large project) never
 * lands in the middle of drawing. `flush` skips both waits, e.g. when the tab is being hidden.
 */
export function createIdleDebounce(
	task: () => void,
	delayMs: number,
	idleTimeoutMs: number,
): IdleDebounce {
	let timer: ReturnType<typeof setTimeout> | null = null;
	let cancelIdle: (() => void) | null = null;

	const cancel = () => {
		if (timer !== null) {
			clearTimeout(timer);
			timer = null;
		}
		if (cancelIdle) {
			cancelIdle();
			cancelIdle = null;
		}
	};

	return {
		schedule() {
			cancel();
			timer = setTimeout(() => {
				timer = null;
				cancelIdle = scheduleIdle(() => {
					cancelIdle = null;
					task();
				}, idleTimeoutMs);
			}, delayMs);
		},
		flush() {
			if (timer === null && cancelIdle === null) return false;
			cancel();
			task();
			return true;
		},
		cancel,
		get pending() {
			return timer !== null || cancelIdle !== null;
		},
	};
}
