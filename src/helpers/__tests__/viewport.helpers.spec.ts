import { describe, expect, it } from 'vitest';
import {
	CONTAINER_MARGIN_X,
	CONTAINER_MARGIN_Y,
	MIN_CANVAS_CSS_SIDE,
	MIN_VISIBLE_SHEET_PX,
	clampPan,
	computeFitCanvasCssSize,
	computeZoomAtPoint,
	getWheelAction,
	getWheelZoomDelta,
	isMouseWheel,
	fitImageToCanvas,
	isDoubleTap,
} from '@/helpers/viewport.helpers';

const viewport = { width: 1000, height: 800 };
const sheet = { width: 600, height: 400 };

describe('clampPan', () => {
	it('keeps a pan that already leaves the sheet reachable', () => {
		expect(clampPan({ x: 50, y: -30 }, 1, sheet, viewport)).toEqual({ x: 50, y: -30 });
	});

	it('stops the sheet from leaving through the right edge, keeping a strip visible', () => {
		// base left = 200, so the sheet starts at 200 + pan; it must start at most at 1000 - 80
		const result = clampPan({ x: 5000, y: 0 }, 1, sheet, viewport);
		expect(result.x).toBe(viewport.width - MIN_VISIBLE_SHEET_PX - 200);
	});

	it('stops the sheet from leaving through the left edge', () => {
		// the sheet ends at 200 + 600 + pan; its right side must stay at least 80 px inside
		const result = clampPan({ x: -5000, y: 0 }, 1, sheet, viewport);
		expect(result.x).toBe(MIN_VISIBLE_SHEET_PX - sheet.width - 200);
	});

	it('clamps the vertical axis the same way', () => {
		const base = (viewport.height - sheet.height) / 2;
		expect(clampPan({ x: 0, y: 5000 }, 1, sheet, viewport).y).toBe(
			viewport.height - MIN_VISIBLE_SHEET_PX - base,
		);
		expect(clampPan({ x: 0, y: -5000 }, 1, sheet, viewport).y).toBe(
			MIN_VISIBLE_SHEET_PX - sheet.height - base,
		);
	});

	it('uses the scaled sheet size, so a zoomed sheet can be panned further', () => {
		const zoomed = clampPan({ x: -5000, y: 0 }, 4, sheet, viewport);
		const normal = clampPan({ x: -5000, y: 0 }, 1, sheet, viewport);
		expect(zoomed.x).toBeLessThan(normal.x);
		expect(zoomed.x).toBe(MIN_VISIBLE_SHEET_PX - sheet.width * 4 - 200);
	});

	it('keeps a tiny sheet entirely reachable', () => {
		const tiny = { width: 30, height: 30 };
		const far = clampPan({ x: 5000, y: 5000 }, 1, tiny, viewport);
		// at most the whole 30 px stays inside the viewport edge
		expect(far.x).toBe(viewport.width - 30 - (viewport.width - 30) / 2);
		expect(far.y).toBe(viewport.height - 30 - (viewport.height - 30) / 2);
	});

	it('honours a custom visible strip', () => {
		const result = clampPan({ x: 5000, y: 0 }, 1, sheet, viewport, 200);
		expect(result.x).toBe(viewport.width - 200 - 200);
	});
});

describe('computeFitCanvasCssSize', () => {
	it('fits canvas within container preserving aspect ratio when height is constrained', () => {
		const canvas = { width: 1240, height: 1754 };
		const container = { width: 800, height: 600 };
		const fit = computeFitCanvasCssSize(canvas, container);

		const availableH = container.height - CONTAINER_MARGIN_Y;
		expect(fit.height).toBe(availableH);
		expect(fit.width).toBe(Math.round(availableH * (1240 / 1754)));
	});

	it('fits canvas within container preserving aspect ratio when width is constrained', () => {
		const canvas = { width: 1754, height: 1240 };
		const container = { width: 500, height: 800 };
		const fit = computeFitCanvasCssSize(canvas, container);

		const availableW = container.width - CONTAINER_MARGIN_X;
		expect(fit.width).toBe(availableW);
		expect(fit.height).toBe(Math.round(availableW * (1240 / 1754)));
	});

	it('respects custom margins', () => {
		const canvas = { width: 1000, height: 1000 };
		const container = { width: 500, height: 500 };
		const fit = computeFitCanvasCssSize(canvas, container, { marginX: 100, marginY: 50 });

		expect(fit.width).toBe(400);
		expect(fit.height).toBe(400);
	});

	it('clamps to MIN_CANVAS_CSS_SIDE on very small screens', () => {
		const canvas = { width: 1000, height: 1000 };
		const container = { width: 100, height: 100 };
		const fit = computeFitCanvasCssSize(canvas, container);

		expect(fit.width).toBe(MIN_CANVAS_CSS_SIDE);
		expect(fit.height).toBe(MIN_CANVAS_CSS_SIDE);
	});
});

describe('fitImageToCanvas', () => {
	it('upscales images with minSide below MIN_CANVAS_SIDE', () => {
		const size = { width: 500, height: 400 };
		const fit = fitImageToCanvas(size);

		// minSide is 400 -> upscale to 1000 (ratio 2.5)
		expect(fit.height).toBe(1000);
		expect(fit.width).toBe(1250);
	});

	it('downscales huge images exceeding MAX_SIDE or MAX_PIXELS', () => {
		const size = { width: 4000, height: 3000 };
		const fit = fitImageToCanvas(size);

		expect(Math.max(fit.width, fit.height)).toBeLessThanOrEqual(2048);
		expect(fit.width * fit.height).toBeLessThanOrEqual(4.5e6);
	});
});

describe('computeZoomAtPoint', () => {
	it('keeps point under cursor fixed after zooming', () => {
		const res = computeZoomAtPoint({
			currentScale: 1,
			currentPan: { x: 0, y: 0 },
			cursorClient: { x: 500, y: 400 },
			canvasBoundingRect: { left: 200, top: 100 },
			deltaY: -100, // Zoom in
		});

		expect(res.scale).toBeGreaterThan(1);
		// Local coordinate was (500-200)/1 = 300, (400-100)/1 = 300
		// Under new scale, 200 + res.pan.x + 300 * res.scale should equal 500
		const screenX = 200 + res.pan.x + 300 * res.scale;
		const screenY = 100 + res.pan.y + 300 * res.scale;
		expect(screenX).toBeCloseTo(500, 2);
		expect(screenY).toBeCloseTo(400, 2);
	});

	it('returns same scale and pan when deltaY is 0', () => {
		const res = computeZoomAtPoint({
			currentScale: 1,
			currentPan: { x: 10, y: 20 },
			cursorClient: { x: 100, y: 100 },
			canvasBoundingRect: { left: 0, top: 0 },
			deltaY: 0,
		});

		expect(res.scale).toBe(1);
		expect(res.pan).toEqual({ x: 10, y: 20 });
	});
});

describe('isDoubleTap', () => {
	it('detects two taps within time and distance limits', () => {
		const t1 = { time: 1000, x: 100, y: 100 };
		const t2 = { time: 1200, x: 105, y: 102 };
		expect(isDoubleTap(t1, t2)).toBe(true);
	});

	it('rejects taps that are too slow', () => {
		const t1 = { time: 1000, x: 100, y: 100 };
		const t2 = { time: 1450, x: 105, y: 102 };
		expect(isDoubleTap(t1, t2)).toBe(false);
	});

	it('rejects taps that are too far apart', () => {
		const t1 = { time: 1000, x: 100, y: 100 };
		const t2 = { time: 1150, x: 150, y: 100 };
		expect(isDoubleTap(t1, t2)).toBe(false);
	});

	it('rejects missing previous tap', () => {
		expect(isDoubleTap(null, { time: 1000, x: 0, y: 0 })).toBe(false);
	});
});

describe('isMouseWheel', () => {
	it('takes a Chromium mouse notch for a mouse', () => {
		expect(isMouseWheel({ deltaX: 0, deltaY: 100, deltaMode: 0, wheelDeltaY: -120 })).toBe(true);
		// Windows display scale 125%
		expect(isMouseWheel({ deltaX: 0, deltaY: 125, deltaMode: 0, wheelDeltaY: -120 })).toBe(true);
	});

	it('takes a Chromium touchpad scroll for a touchpad', () => {
		expect(isMouseWheel({ deltaX: 0, deltaY: 4, deltaMode: 0, wheelDeltaY: -12 })).toBe(false);
		expect(isMouseWheel({ deltaX: 0, deltaY: 120, deltaMode: 0, wheelDeltaY: -360 })).toBe(false);
		expect(isMouseWheel({ deltaX: 2, deltaY: 6, deltaMode: 0, wheelDeltaY: -18 })).toBe(false);
	});

	it('takes a Firefox line step for a mouse', () => {
		expect(isMouseWheel({ deltaX: 0, deltaY: 3, deltaMode: 1 })).toBe(true);
		expect(getWheelZoomDelta({ deltaX: 0, deltaY: 3, deltaMode: 1 })).toBe(99);
	});

	it('falls back to the step size without the legacy value', () => {
		expect(isMouseWheel({ deltaX: 0, deltaY: 100, deltaMode: 0 })).toBe(true);
		expect(isMouseWheel({ deltaX: 0, deltaY: 7.5, deltaMode: 0 })).toBe(false);
	});
});

describe('getWheelAction', () => {
	const keys = { ctrlKey: false, shiftKey: false, altKey: false };
	const notch = { deltaX: 0, deltaY: 100, deltaMode: 0, wheelDeltaY: -120 };

	it('zooms with a plain mouse wheel and with Ctrl', () => {
		expect(getWheelAction({ ...notch, ...keys })).toEqual({ kind: 'zoom', deltaY: 100 });
		expect(
			getWheelAction({
				deltaX: 0,
				deltaY: 4,
				deltaMode: 0,
				wheelDeltaY: -12,
				...keys,
				ctrlKey: true,
			}),
		).toEqual({ kind: 'zoom', deltaY: 4 });
	});

	it('pans sideways with Shift, whichever axis the browser reports', () => {
		expect(getWheelAction({ ...notch, ...keys, shiftKey: true })).toEqual({
			kind: 'pan',
			dx: 100,
			dy: 0,
		});
		expect(
			getWheelAction({ deltaX: 100, deltaY: 0, deltaMode: 0, ...keys, shiftKey: true }),
		).toEqual({ kind: 'pan', dx: 100, dy: 0 });
	});

	it('pans up and down with Alt', () => {
		expect(getWheelAction({ ...notch, ...keys, altKey: true })).toEqual({
			kind: 'pan',
			dx: 0,
			dy: 100,
		});
	});

	it('pans with a touchpad scroll', () => {
		expect(
			getWheelAction({ deltaX: 3, deltaY: 6, deltaMode: 0, wheelDeltaY: -18, ...keys }),
		).toEqual({ kind: 'pan', dx: 3, dy: 6 });
	});
});
