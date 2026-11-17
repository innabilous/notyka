import { REFERENCE_SHORT_SIDE } from '@/constants/editor.constants';

/**
 * Unit scale `U` converts stamp sizes (stored in abstract units) into canvas pixels.
 * It must depend only on the canvas itself, never on the viewport, otherwise the same
 * project renders stamps at different sizes on different screens.
 */
export function computeUnitScale(width: number, height: number): number {
	const shortSide = Math.min(width, height);
	if (!(shortSide > 0)) return 1;
	return shortSide / REFERENCE_SHORT_SIDE;
}

/** Canvas pixels per one CSS pixel of the displayed canvas (without zoom) */
export function getCanvasPixelsPerCssPixel(canvasWidth: number, cssWidth: number): number {
	if (!(canvasWidth > 0) || !(cssWidth > 0)) return 1;
	return canvasWidth / cssWidth;
}

/** On-screen CSS pixels occupied by one unit of stamp size (without zoom) */
export function getUnitCssSize(unitScale: number, canvasPixelsPerCssPixel: number): number {
	if (!(canvasPixelsPerCssPixel > 0)) return 1;
	return unitScale / canvasPixelsPerCssPixel;
}
