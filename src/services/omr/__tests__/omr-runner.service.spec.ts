import { describe, expect, it, vi } from 'vitest';
import {
	createOmrRunner,
	OmrCancelledError,
	OmrWorkerLike,
} from '@/services/omr/omr-runner.service';
import { OmrWorkerRequest } from '@/services/omr/omr-worker-protocol';
import { RecognizedSheetResult } from '@/services/omr/omr.types';

class FakeWorker implements OmrWorkerLike {
	requests: OmrWorkerRequest[] = [];
	terminated = false;
	private listeners: Partial<Record<'message' | 'error', (event: MessageEvent<unknown>) => void>> =
		{};

	postMessage(message: OmrWorkerRequest): void {
		this.requests.push(message);
	}

	// A MessageEvent is an Event too, so one listener type serves both overloads
	addEventListener(
		type: 'message' | 'error',
		listener: (event: MessageEvent<unknown>) => void,
	): void {
		this.listeners[type] = listener;
	}

	terminate(): void {
		this.terminated = true;
	}

	reply(id: number, result: RecognizedSheetResult): void {
		this.listeners.message?.(new MessageEvent('message', { data: { id, ok: true, result } }));
	}

	fail(): void {
		this.listeners.error?.(new MessageEvent('error'));
	}
}

const image = () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
const result: RecognizedSheetResult = { staves: [], notes: [] };

describe('omr-runner.service', () => {
	it('resolves with the worker result', async () => {
		const worker = new FakeWorker();
		const runner = createOmrRunner(() => worker);
		const run = runner.recognize(image(), { sensitivity: 0.5 });
		expect(worker.requests).toHaveLength(1);
		worker.reply(worker.requests[0].id, result);
		await expect(run).resolves.toBe(result);
	});

	it('cancels a busy run when a newer one starts and uses a fresh worker', async () => {
		const workers: FakeWorker[] = [];
		const runner = createOmrRunner(() => {
			const w = new FakeWorker();
			workers.push(w);
			return w;
		});
		const first = runner.recognize(image(), { sensitivity: 0.3 });
		const second = runner.recognize(image(), { sensitivity: 0.6 });
		await expect(first).rejects.toBeInstanceOf(OmrCancelledError);
		expect(workers[0].terminated).toBe(true);
		expect(workers).toHaveLength(2);
		workers[1].reply(workers[1].requests[0].id, result);
		await expect(second).resolves.toBe(result);
	});

	it('ignores a reply to a run that is no longer pending', async () => {
		const worker = new FakeWorker();
		const runner = createOmrRunner(() => worker);
		const run = runner.recognize(image(), {});
		const { id } = worker.requests[0];
		worker.reply(id + 100, { staves: [], notes: [] });
		worker.reply(id, result);
		await expect(run).resolves.toBe(result);
	});

	it('runs on the main thread when there is no worker', async () => {
		const create = vi.fn(() => null);
		const runner = createOmrRunner(create);
		const blank = { data: new Uint8ClampedArray(16 * 16 * 4).fill(255), width: 16, height: 16 };
		await expect(runner.recognize(blank, {})).resolves.toMatchObject({ notes: [] });
		await runner.recognize(blank, {});
		expect(create).toHaveBeenCalledTimes(1);
	});

	it('falls back to the main thread after the worker fails', async () => {
		const worker = new FakeWorker();
		const create = vi.fn(() => worker);
		const runner = createOmrRunner(create);
		const run = runner.recognize(image(), {});
		worker.fail();
		await expect(run).rejects.toThrow('OMR worker failed');
		const blank = { data: new Uint8ClampedArray(16 * 16 * 4).fill(255), width: 16, height: 16 };
		await expect(runner.recognize(blank, {})).resolves.toMatchObject({ notes: [] });
		expect(create).toHaveBeenCalledTimes(1);
	});
});
