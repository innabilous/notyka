import { OmrRecognizeOptions, RecognizedSheetResult } from './omr.types';

/** Pixels of the sheet photo, as `ImageData` carries them; the buffer is moved, not copied */
export interface OmrImage {
	data: Uint8ClampedArray;
	width: number;
	height: number;
}

export interface OmrWorkerRequest {
	id: number;
	image: OmrImage;
	options: OmrRecognizeOptions;
}

export type OmrWorkerResponse =
	| { id: number; ok: true; result: RecognizedSheetResult }
	| { id: number; ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

export function isOmrWorkerRequest(value: unknown): value is OmrWorkerRequest {
	if (!isRecord(value) || typeof value.id !== 'number') return false;
	const { image, options } = value;
	return (
		isRecord(image) &&
		image.data instanceof Uint8ClampedArray &&
		typeof image.width === 'number' &&
		typeof image.height === 'number' &&
		isRecord(options)
	);
}

function isRecognizedSheetResult(value: unknown): value is RecognizedSheetResult {
	return isRecord(value) && Array.isArray(value.staves) && Array.isArray(value.notes);
}

export function isOmrWorkerResponse(value: unknown): value is OmrWorkerResponse {
	if (!isRecord(value) || typeof value.id !== 'number') return false;
	if (value.ok === true) return isRecognizedSheetResult(value.result);
	return value.ok === false && typeof value.error === 'string';
}
