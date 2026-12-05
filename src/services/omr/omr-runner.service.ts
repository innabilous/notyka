import { recognizeSheetNotes } from './notehead-detector.service';
import { OmrRecognizeOptions, RecognizedSheetResult } from './omr.types';
import { isOmrWorkerResponse, OmrImage, OmrWorkerRequest } from './omr-worker-protocol';

/** The part of `Worker` the runner uses; tests pass a fake */
export interface OmrWorkerLike {
	postMessage(message: OmrWorkerRequest, transfer: Transferable[]): void;
	addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
	addEventListener(type: 'error', listener: (event: Event) => void): void;
	terminate(): void;
}

/** A recognition that a newer one replaced; callers ignore it */
export class OmrCancelledError extends Error {
	constructor() {
		super('OMR run was replaced by a newer one');
		this.name = 'OmrCancelledError';
	}
}

export interface OmrRunner {
	/** Recognizes the sheet; a newer call or `cancel` rejects this one with `OmrCancelledError` */
	recognize(image: OmrImage, options: OmrRecognizeOptions): Promise<RecognizedSheetResult>;
	/** Stops the running recognition, if any */
	cancel(): void;
}

interface PendingRun {
	id: number;
	resolve: (result: RecognizedSheetResult) => void;
	reject: (error: Error) => void;
}

/**
 * Runs recognition in a worker. A new run terminates the busy worker instead of queueing behind
 * it, so only the latest slider position is computed. Without a worker it runs on the main thread
 */
export function createOmrRunner(createWorker: () => OmrWorkerLike | null): OmrRunner {
	let worker: OmrWorkerLike | null = null;
	let pending: PendingRun | null = null;
	let nextId = 1;
	let workerUnavailable = false;

	const stop = () => {
		if (!pending) return;
		pending.reject(new OmrCancelledError());
		pending = null;
		//! Зайнятий воркер не перервати повідомленням — зупиняємо його й створимо новий
		worker?.terminate();
		worker = null;
	};

	const getWorker = (): OmrWorkerLike | null => {
		if (worker || workerUnavailable) return worker;
		try {
			worker = createWorker();
		} catch {
			worker = null;
		}
		if (!worker) {
			workerUnavailable = true;
			return null;
		}
		const own = worker;
		own.addEventListener('message', (event) => {
			const response = event.data;
			if (!isOmrWorkerResponse(response) || !pending || response.id !== pending.id) return;
			const run = pending;
			pending = null;
			if (response.ok) run.resolve(response.result);
			else run.reject(new Error(response.error));
		});
		own.addEventListener('error', () => {
			if (worker !== own) return;
			//! Воркер не завантажився чи впав — далі рахуємо в головному потоці
			workerUnavailable = true;
			worker = null;
			const run = pending;
			pending = null;
			run?.reject(new Error('OMR worker failed'));
		});
		return own;
	};

	return {
		recognize(image, options) {
			stop();
			const target = getWorker();
			if (!target) {
				return new Promise((resolve, reject) => {
					try {
						resolve(recognizeSheetNotes(image, options));
					} catch (err) {
						reject(err instanceof Error ? err : new Error(String(err)));
					}
				});
			}
			const id = nextId++;
			return new Promise((resolve, reject) => {
				pending = { id, resolve, reject };
				target.postMessage({ id, image, options }, [image.data.buffer]);
			});
		},
		cancel: stop,
	};
}

/** The browser worker; `null` where workers are not available (old browsers, tests) */
export function createBrowserOmrWorker(): OmrWorkerLike | null {
	if (typeof Worker === 'undefined') return null;
	return new Worker(new URL('../../workers/omr.worker.ts', import.meta.url), { type: 'module' });
}

let sharedRunner: OmrRunner | null = null;

/** One runner for the app: its worker is created on the first recognition and then reused */
export function getOmrRunner(): OmrRunner {
	sharedRunner ??= createOmrRunner(createBrowserOmrWorker);
	return sharedRunner;
}
