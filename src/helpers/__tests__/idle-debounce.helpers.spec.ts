import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIdleDebounce, scheduleIdle } from '@/helpers/idle-debounce.helpers';

// A controllable stand-in for requestIdleCallback
function stubIdleCallbacks() {
	const queue = new Map<number, () => void>();
	let nextHandle = 1;
	const request = vi.fn((callback: () => void) => {
		const handle = nextHandle++;
		queue.set(handle, callback);
		return handle;
	});
	const cancel = vi.fn((handle: number) => {
		queue.delete(handle);
	});
	vi.stubGlobal('requestIdleCallback', request);
	vi.stubGlobal('cancelIdleCallback', cancel);
	return {
		request,
		cancel,
		get size() {
			return queue.size;
		},
		runAll() {
			const callbacks = [...queue.values()];
			queue.clear();
			callbacks.forEach((callback) => callback());
		},
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('scheduleIdle', () => {
	it('uses requestIdleCallback with the timeout when available', () => {
		const idle = stubIdleCallbacks();
		const callback = vi.fn();

		scheduleIdle(callback, 3000);

		expect(idle.request).toHaveBeenCalledWith(expect.any(Function), { timeout: 3000 });
		expect(callback).not.toHaveBeenCalled();
		idle.runAll();
		expect(callback).toHaveBeenCalledTimes(1);
	});

	it('cancels the idle request', () => {
		const idle = stubIdleCallbacks();
		const callback = vi.fn();
		const cancel = scheduleIdle(callback, 1000);

		cancel();
		idle.runAll();

		expect(idle.cancel).toHaveBeenCalledTimes(1);
		expect(callback).not.toHaveBeenCalled();
	});

	it('falls back to a timeout without requestIdleCallback', () => {
		vi.stubGlobal('requestIdleCallback', undefined);
		const callback = vi.fn();

		scheduleIdle(callback, 1000);
		expect(callback).not.toHaveBeenCalled();
		vi.advanceTimersByTime(0);

		expect(callback).toHaveBeenCalledTimes(1);
	});

	it('cancels the fallback timeout', () => {
		vi.stubGlobal('requestIdleCallback', undefined);
		const callback = vi.fn();

		scheduleIdle(callback, 1000)();
		vi.advanceTimersByTime(10);

		expect(callback).not.toHaveBeenCalled();
	});
});

describe('createIdleDebounce', () => {
	it('waits for the delay and then for an idle moment', () => {
		const idle = stubIdleCallbacks();
		const task = vi.fn();
		const debounce = createIdleDebounce(task, 800, 3000);

		debounce.schedule();
		vi.advanceTimersByTime(799);
		expect(idle.request).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(idle.request).toHaveBeenCalledTimes(1);
		expect(task).not.toHaveBeenCalled();

		idle.runAll();
		expect(task).toHaveBeenCalledTimes(1);
		expect(debounce.pending).toBe(false);
	});

	it('postpones the task on every new schedule', () => {
		stubIdleCallbacks();
		const task = vi.fn();
		const debounce = createIdleDebounce(task, 800, 3000);

		debounce.schedule();
		vi.advanceTimersByTime(500);
		debounce.schedule();
		vi.advanceTimersByTime(500);

		expect(debounce.pending).toBe(true);
		vi.advanceTimersByTime(300);
		// The delay passed, now only the idle callback is left
		expect(debounce.pending).toBe(true);
	});

	it('drops a waiting idle request when a new change arrives', () => {
		const idle = stubIdleCallbacks();
		const task = vi.fn();
		const debounce = createIdleDebounce(task, 800, 3000);

		debounce.schedule();
		vi.advanceTimersByTime(800);
		expect(idle.size).toBe(1);

		debounce.schedule();
		expect(idle.size).toBe(0);
		idle.runAll();
		expect(task).not.toHaveBeenCalled();
	});

	it('runs once for a burst of changes', () => {
		const idle = stubIdleCallbacks();
		const task = vi.fn();
		const debounce = createIdleDebounce(task, 800, 3000);

		for (let i = 0; i < 20; i++) {
			debounce.schedule();
			vi.advanceTimersByTime(100);
		}
		vi.advanceTimersByTime(800);
		idle.runAll();

		expect(task).toHaveBeenCalledTimes(1);
	});

	it('flush runs the waiting task immediately and clears both waits', () => {
		const idle = stubIdleCallbacks();
		const task = vi.fn();
		const debounce = createIdleDebounce(task, 800, 3000);

		debounce.schedule();
		expect(debounce.flush()).toBe(true);
		expect(task).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(5000);
		idle.runAll();
		expect(task).toHaveBeenCalledTimes(1);
		expect(debounce.pending).toBe(false);
	});

	it('flush also runs a task that already waits for idle time', () => {
		const idle = stubIdleCallbacks();
		const task = vi.fn();
		const debounce = createIdleDebounce(task, 800, 3000);

		debounce.schedule();
		vi.advanceTimersByTime(800);
		expect(debounce.flush()).toBe(true);

		idle.runAll();
		expect(task).toHaveBeenCalledTimes(1);
	});

	it('flush does nothing when no task is waiting', () => {
		const task = vi.fn();
		const debounce = createIdleDebounce(task, 800, 3000);
		expect(debounce.flush()).toBe(false);
		expect(task).not.toHaveBeenCalled();
	});

	it('cancel drops the task without running it', () => {
		const idle = stubIdleCallbacks();
		const task = vi.fn();
		const debounce = createIdleDebounce(task, 800, 3000);

		debounce.schedule();
		debounce.cancel();
		vi.advanceTimersByTime(5000);
		idle.runAll();

		expect(task).not.toHaveBeenCalled();
		expect(debounce.pending).toBe(false);
	});

	it('can be scheduled again after the task ran', () => {
		const idle = stubIdleCallbacks();
		const task = vi.fn();
		const debounce = createIdleDebounce(task, 800, 3000);

		debounce.schedule();
		vi.advanceTimersByTime(800);
		idle.runAll();
		debounce.schedule();
		vi.advanceTimersByTime(800);
		idle.runAll();

		expect(task).toHaveBeenCalledTimes(2);
	});
});
