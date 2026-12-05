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

/** What a wheel event carries; `wheelDeltaY` is the legacy Chromium value, absent elsewhere */
export interface WheelSample {
	deltaX: number;
	deltaY: number;
	deltaMode: number;
	wheelDeltaY?: number;
}

/** `deltaMode` of a wheel that reports lines, as Firefox does for a mouse wheel */
const DELTA_LINE = 1;
/** Pixels in one wheel line, to bring Firefox notches to the size of Chromium ones */
const LINE_HEIGHT_PX = 33;

/**
 * Whether the wheel event comes from a mouse wheel rather than a touchpad.
 * A touchpad scroll reports `wheelDeltaY` as three times `deltaY` in Chromium; a mouse notch
 * reports 120 against 100. Without `wheelDeltaY`, a mouse notch is a large whole vertical step
 */
export function isMouseWheel({ deltaX, deltaY, deltaMode, wheelDeltaY }: WheelSample): boolean {
	// A sideways step (Shift+wheel, touchpad) always pans
	if (deltaX !== 0 || deltaY === 0) return false;
	if (deltaMode === DELTA_LINE) return true;
	if (wheelDeltaY !== undefined && wheelDeltaY !== 0) {
		return Math.abs(Math.abs(wheelDeltaY) - Math.abs(deltaY) * 3) > 1.5;
	}
	return Number.isInteger(deltaY) && Math.abs(deltaY) >= 50;
}

/** Wheel step in pixels for `computeZoomAtPoint`, whatever unit the browser reports */
export function getWheelZoomDelta({ deltaY, deltaMode }: WheelSample): number {
	return deltaMode === DELTA_LINE ? deltaY * LINE_HEIGHT_PX : deltaY;
}

/** What a wheel event does to the view */
export type WheelAction =
	{ kind: 'zoom'; deltaY: number } | { kind: 'pan'; dx: number; dy: number };

/**
 * Decides what a wheel event does. Shift pans sideways and Alt pans up and down with any wheel;
 * Ctrl (touchpad pinch included) and a plain mouse wheel zoom; a touchpad scroll pans as is
 */
export function getWheelAction(
	sample: WheelSample & { ctrlKey: boolean; shiftKey: boolean; altKey: boolean },
): WheelAction {
	// A browser may already turn Shift+wheel sideways; take whichever axis carries the step
	const step = sample.deltaY !== 0 ? sample.deltaY : sample.deltaX;
	const px = sample.deltaMode === DELTA_LINE ? step * LINE_HEIGHT_PX : step;
	if (sample.shiftKey) return { kind: 'pan', dx: px, dy: 0 };
	if (sample.altKey) return { kind: 'pan', dx: 0, dy: px };
	if (sample.ctrlKey || isMouseWheel(sample)) {
		return { kind: 'zoom', deltaY: getWheelZoomDelta(sample) };
	}
	return { kind: 'pan', dx: sample.deltaX, dy: sample.deltaY };
}
