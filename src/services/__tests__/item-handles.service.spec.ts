import { describe, expect, it, vi } from 'vitest';
import {
	canRotateItem,
	getItemBounds,
	getItemHandles,
	getRotateOrbitPoint,
	HANDLE_HIT_RADIUS_CSS,
	HandleView,
	hitItemHandle,
	ItemHandle,
} from '@/services/item-handles.service';
import { StampItem, StampMeasureContext } from '@/types/editor.types';

function createMeasureCtx(): StampMeasureContext {
	return {
		font: '16px sans-serif',
		measureText: (text: string) => ({ width: text.length * 10 }),
		save: vi.fn(),
		restore: vi.fn(),
		textAlign: 'start',
		textBaseline: 'alphabetic',
	};
}

function note(x = 500, y = 500): StampItem {
	return {
		id: 'n',
		x,
		y,
		size: 6,
		category: 'notes',
		text: 'Ре',
		mainColor: '#000',
		strokeColor: '#fff',
	};
}

function rect(overrides: Partial<StampItem> = {}): StampItem {
	return {
		id: 'r',
		x: 500,
		y: 500,
		size: 2,
		category: 'shapes',
		shapeType: 'rect',
		text: 'rect',
		mainColor: 'transparent',
		strokeColor: '#f00',
		width: 100,
		height: 60,
		...overrides,
	};
}

function view(canvasPxPerScreenPx = 1): HandleView {
	return { canvasPxPerScreenPx, canvasWidth: 1000, canvasHeight: 1000 };
}

const byKind = (handles: ItemHandle[], kind: ItemHandle['kind']) =>
	handles.find((h) => h.kind === kind);

describe('item-handles.service', () => {
	it.each([0.5, 1, 3])('keeps the touch zone at 44 CSS px at canvas/screen ratio %s', (k) => {
		const handles = getItemHandles(rect(), 1, createMeasureCtx(), view(k), { resize: true });
		for (const h of handles) {
			expect(h.hitRadius / k).toBe(HANDLE_HIT_RADIUS_CSS);
		}
	});

	it('puts dragged handles below the item and delete above it on the left', () => {
		const ctx = createMeasureCtx();
		const item = rect();
		const bounds = getItemBounds(item, 1, ctx);
		const handles = getItemHandles(item, 1, ctx, view(), { resize: true });
		expect(handles.map((h) => h.kind).sort()).toEqual(['delete', 'move', 'resize', 'rotate']);
		for (const h of handles.filter((x) => x.kind !== 'delete')) {
			expect(h.y).toBeGreaterThan(bounds.maxY);
		}
		const del = byKind(handles, 'delete');
		expect(del?.y).toBeLessThan(bounds.minY);
		expect(del?.x).toBeLessThan(bounds.minX);
		expect(byKind(handles, 'resize')?.x).toBeGreaterThan(bounds.maxX);
		expect(byKind(handles, 'rotate')?.x).toBeLessThan(bounds.minX);
	});

	it('moves the handles above the item at the bottom edge of the canvas', () => {
		const ctx = createMeasureCtx();
		const item = rect({ y: 960 });
		const bounds = getItemBounds(item, 1, ctx);
		const handles = getItemHandles(item, 1, ctx, view(), { resize: true });
		for (const h of handles.filter((x) => x.kind !== 'delete')) {
			expect(h.y).toBeLessThan(bounds.minY);
		}
		// Delete goes to the opposite side (clamped to the canvas edge here)
		expect(byKind(handles, 'delete')?.y).toBeGreaterThan(bounds.minY);
	});

	it('turns text, custom stamps and drawings, but keeps music symbols upright', () => {
		expect(canRotateItem({ ...note(), category: 'text' })).toBe(true);
		expect(canRotateItem({ ...note(), category: 'custom' })).toBe(true);
		expect(canRotateItem({ ...note(), category: 'draw', isDrawing: true })).toBe(true);
		for (const category of ['chords', 'count', 'clefs', 'rests', 'meter', 'barmarks'] as const) {
			expect(canRotateItem({ ...note(), category })).toBe(false);
		}
	});

	it('gives notes no rotate handle', () => {
		expect(canRotateItem(note())).toBe(false);
		const handles = getItemHandles(note(), 1, createMeasureCtx(), view(), { resize: true });
		expect(byKind(handles, 'rotate')).toBeUndefined();
	});

	it('hides the resize handle when resize handles are off', () => {
		const handles = getItemHandles(note(), 1, createMeasureCtx(), view(), { resize: false });
		expect(handles.map((h) => h.kind)).toEqual(['move', 'delete']);
	});

	it('puts arrow resize handles on its ends', () => {
		const arrow = rect({
			shapeType: 'arrow',
			width: undefined,
			height: undefined,
			endX: 700,
			endY: 520,
		});
		const handles = getItemHandles(arrow, 1, createMeasureCtx(), view(), { resize: true });
		const start = byKind(handles, 'arrow-start');
		const end = byKind(handles, 'arrow-end');
		if (!start || !end) throw new Error('no arrow handles');
		// Beyond the tips, touching but not covering the arrow
		expect(start.x).toBeLessThan(500);
		expect(end.x).toBeGreaterThan(700);
		expect(Math.hypot(start.x - 500, start.y - 500)).toBeGreaterThanOrEqual(start.radius);
		expect(Math.hypot(end.x - 700, end.y - 520)).toBeGreaterThanOrEqual(end.radius);
		expect(byKind(handles, 'rotate')).toBeUndefined();
	});

	it('hits each handle at its own centre even on a tiny note', () => {
		const handles = getItemHandles(note(), 1, createMeasureCtx(), view(), { resize: true });
		for (const h of handles) {
			expect(hitItemHandle({ x: h.x, y: h.y }, handles)?.kind).toBe(h.kind);
		}
	});

	it('moves the rotate handle on its circle at the finger angle', () => {
		const pivot = { x: 100, y: 100 };
		const orbit = { radius: 50, angleOffset: 0 };
		// The finger is far away to the right: the handle stays on the circle, not under the finger
		const p = getRotateOrbitPoint(pivot, { x: 400, y: 100 }, orbit);
		expect(p.x).toBeCloseTo(150);
		expect(p.y).toBeCloseTo(100);
		// A quarter turn of the finger turns the handle a quarter too
		const q = getRotateOrbitPoint(pivot, { x: 100, y: 300 }, orbit);
		expect(q.x).toBeCloseTo(100);
		expect(q.y).toBeCloseTo(150);
	});

	it('misses when the pointer is outside every touch zone', () => {
		const handles = getItemHandles(note(), 1, createMeasureCtx(), view(), { resize: true });
		expect(hitItemHandle({ x: 0, y: 0 }, handles)).toBeNull();
	});
});
