import { Point } from '@/types/editor.types';

export interface Size {
	width: number;
	height: number;
}

/** How much of the sheet must stay on screen so it can never be lost (CSS pixels) */
export const MIN_VISIBLE_SHEET_PX = 80;

/**
 * Keeps the panned sheet reachable.
 *
 * The sheet is centered in the viewport and drawn with `translate(pan) scale(scale)` from its
 * top-left corner, so its scaled rectangle starts at `(viewport - sheet) / 2 + pan`.
 * At least `MIN_VISIBLE_SHEET_PX` of it (or all of it when smaller) stays inside the viewport.
 */
export function clampPan(
	pan: Point,
	scale: number,
	sheet: Size,
	viewport: Size,
	minVisible: number = MIN_VISIBLE_SHEET_PX,
): Point {
	const clampAxis = (value: number, sheetSize: number, viewportSize: number): number => {
		const scaled = sheetSize * scale;
		const base = (viewportSize - sheetSize) / 2;
		const keep = Math.min(minVisible, scaled, viewportSize);
		const min = keep - scaled - base;
		const max = viewportSize - keep - base;
		return Math.min(Math.max(value, min), max);
	};
	return {
		x: clampAxis(pan.x, sheet.width, viewport.width),
		y: clampAxis(pan.y, sheet.height, viewport.height),
	};
}

export function formatZoomPercent(scale: number): string {
	return `${Math.round(scale * 100)}%`;
}

/** True when the view is at the default (fitted) position, so the fit button has nothing to do */
export function isDefaultView(scale: number, pan: Point, tolerance: number = 0.005): boolean {
	return Math.abs(scale - 1) < tolerance && Math.abs(pan.x) < 1 && Math.abs(pan.y) < 1;
}
