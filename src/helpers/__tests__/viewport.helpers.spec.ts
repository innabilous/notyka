import { describe, expect, it } from 'vitest';
import {
	MIN_VISIBLE_SHEET_PX,
	clampPan,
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
