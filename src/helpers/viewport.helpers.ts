import { Point } from '@/types/editor.types';
import { MAX_PIXELS, MAX_SIDE, MIN_CANVAS_SIDE } from '@/constants/editor.constants';

export interface Size {
	width: number;
	height: number;
}

export interface TapEventLike {
	time: number;
	x: number;
	y: number;
}

/**
 * Returns true if two consecutive taps qualify as a double tap gesture
 * within maximum time delay and distance threshold.
 */
export function isDoubleTap(
	lastTap: TapEventLike | null | undefined,
	currentTap: TapEventLike,
	maxDelayMs = 300,
	maxDistancePx = 25,
): boolean {
	if (!lastTap) return false;
	const dt = currentTap.time - lastTap.time;
	if (dt < 40 || dt > maxDelayMs) return false;
	const dx = Math.abs(currentTap.x - lastTap.x);
	const dy = Math.abs(currentTap.y - lastTap.y);
	return Math.hypot(dx, dy) <= maxDistancePx;
}

/** How much of the sheet must stay on screen so it can never be lost (CSS pixels) */
export const MIN_VISIBLE_SHEET_PX = 80;

/** Default container margins so the canvas does not touch the edges and toolbar controls */
export const CONTAINER_MARGIN_X = 20;
export const CONTAINER_MARGIN_Y = 130;
export const MIN_CANVAS_CSS_SIDE = 200;

/**
 * Computes CSS width and height that fit inside container while preserving aspect ratio.
 */
export function computeFitCanvasCssSize(
	canvasSize: Size,
	containerSize: Size,
	margins: { marginX?: number; marginY?: number } = {},
): Size {
	const marginX = margins.marginX ?? CONTAINER_MARGIN_X;
	const marginY = margins.marginY ?? CONTAINER_MARGIN_Y;

	const availableW = Math.max(MIN_CANVAS_CSS_SIDE, containerSize.width - marginX);
	const availableH = Math.max(MIN_CANVAS_CSS_SIDE, containerSize.height - marginY);

	if (canvasSize.width <= 0 || canvasSize.height <= 0) {
		return { width: availableW, height: availableH };
	}

	const fitScale = Math.min(availableW / canvasSize.width, availableH / canvasSize.height);

	return {
		width: Math.max(MIN_CANVAS_CSS_SIDE, Math.round(canvasSize.width * fitScale)),
		height: Math.max(MIN_CANVAS_CSS_SIDE, Math.round(canvasSize.height * fitScale)),
	};
}

/**
 * Calculates optimal canvas buffer dimensions for an imported image.
 * Upscales images smaller than MIN_CANVAS_SIDE to preserve sharpness of stamps,
 * and caps maximum side / total pixels within safe mobile bounds.
 */
export function fitImageToCanvas(
	imageSize: Size,
	limits: { minSide?: number; maxSide?: number; maxPixels?: number } = {},
): Size {
	const minSideLimit = limits.minSide ?? MIN_CANVAS_SIDE;
	const maxSideLimit = limits.maxSide ?? MAX_SIDE;
	const maxPixelsLimit = limits.maxPixels ?? MAX_PIXELS;

	let targetW = imageSize.width;
	let targetH = imageSize.height;
	const minSide = Math.min(targetW, targetH);

	if (minSide > 0 && minSide < minSideLimit) {
		const upscale = minSideLimit / minSide;
		targetW = Math.round(targetW * upscale);
		targetH = Math.round(targetH * upscale);
	}

	const maxSide = Math.max(targetW, targetH);
	if (maxSide > 0) {
		const downscale = Math.min(
			1,
			maxSideLimit / maxSide,
			Math.sqrt(maxPixelsLimit / (targetW * targetH)),
		);
		targetW = Math.round(targetW * downscale);
		targetH = Math.round(targetH * downscale);
	}

	return {
		width: targetW,
		height: targetH,
	};
}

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

export interface ZoomAtPointParams {
	currentScale: number;
	currentPan: Point;
	cursorClient: Point;
	canvasBoundingRect: { left: number; top: number };
	deltaY: number;
	minScale?: number;
	maxScale?: number;
}

export interface ZoomAtPointResult {
	scale: number;
	pan: Point;
}

/**
 * Computes new scale and pan when zooming with mouse wheel / pinch around cursor position.
 */
export function computeZoomAtPoint({
	currentScale,
	currentPan,
	cursorClient,
	canvasBoundingRect,
	deltaY,
	minScale = 0.25,
	maxScale = 8,
}: ZoomAtPointParams): ZoomAtPointResult {
	const nextScale = Math.min(
		Math.max(minScale, currentScale * Math.exp(-deltaY * 0.0015)),
		maxScale,
	);
	if (nextScale === currentScale) {
		return { scale: currentScale, pan: currentPan };
	}

	const lx = (cursorClient.x - canvasBoundingRect.left) / currentScale;
	const ly = (cursorClient.y - canvasBoundingRect.top) / currentScale;
	const baseLeft = canvasBoundingRect.left - currentPan.x;
	const baseTop = canvasBoundingRect.top - currentPan.y;

	return {
		scale: nextScale,
		pan: {
			x: cursorClient.x - lx * nextScale - baseLeft,
			y: cursorClient.y - ly * nextScale - baseTop,
		},
	};
}
