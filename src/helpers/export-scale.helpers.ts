import { MAX_PIXELS, MAX_SIDE } from '@/constants/editor.constants';

/**
 * Computes a safe scale factor for exporting high-DPI canvas
 * without exceeding memory budgets or canvas dimensions limits.
 */
export function computeSafeExportScale(
	width: number,
	height: number,
	desiredScale: number = 2,
	maxPixels: number = MAX_PIXELS,
	maxSide: number = MAX_SIDE,
): number {
	if (width <= 0 || height <= 0 || desiredScale <= 1) return 1;

	let scale = desiredScale;
	if (width * scale > maxSide || height * scale > maxSide) {
		scale = Math.min(maxSide / width, maxSide / height);
	}
	if (width * scale * (height * scale) > maxPixels) {
		scale = Math.sqrt(maxPixels / (width * height));
	}

	return Math.max(1, Math.floor(scale * 100) / 100);
}
