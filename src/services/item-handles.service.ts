import { getStampCategory, getStampFont } from '@/helpers/stamp.helpers';
import {
	calculateStampBox,
	CanvasDrawingContext,
	getCanvasThemeColors,
	getStampBoundingPoints,
	getStampLines,
} from '@/services/canvas-renderer.service';
import {
	isShapeStamp,
	Point,
	StampCategory,
	StampItem,
	StampMeasureContext,
} from '@/types/editor.types';

/**
 * One source of truth for the active item's frame and on-canvas handles: where they are, how big
 * they are and which one a pointer hits. Drawing and hit-testing both read from here.
 *
 * Layout: handles that are dragged (move, resize, rotate) sit below the item, because the hand
 * comes from below and a finger there does not cover the item. Delete is a tap, so it sits in the
 * opposite top-left corner, away from the dragged handles.
 */

export type ItemHandleKind = 'move' | 'resize' | 'rotate' | 'delete' | 'arrow-start' | 'arrow-end';

export interface ItemHandle {
	kind: ItemHandleKind;
	x: number;
	y: number;
	/** Visible radius in canvas pixels */
	radius: number;
	/** Touch radius in canvas pixels */
	hitRadius: number;
	/** Where the thin line to the handle starts: the frame edge or corner it belongs to */
	stemFrom?: Point;
}

export interface HandleView {
	/** Canvas pixels per on-screen CSS pixel: `pixelsPerCssPixel / scale` */
	canvasPxPerScreenPx: number;
	canvasWidth: number;
	canvasHeight: number;
}

// Sizes in on-screen CSS pixels, so handles look and feel the same at any zoom and photo size
export const HANDLE_HIT_RADIUS_CSS = 22;
const HANDLE_RADIUS_CSS = 12;
const MOVE_HANDLE_RADIUS_CSS = 14;
const DELETE_RADIUS_CSS = 11;
const ARROW_END_RADIUS_CSS = 8;
const CORNER_GAP_CSS = 18;
const MOVE_DROP_CSS = 46;
const FRAME_PAD_CSS = 4;
const FRAME_RADIUS_CSS = 4;
const DELETE_COLOR = '#ef4444';

/** Music symbols stand upright on the staff, so they never turn */
const UPRIGHT_CATEGORIES: readonly StampCategory[] = [
	'notes',
	'chords',
	'count',
	'clefs',
	'rests',
	'meter',
	'barmarks',
];

export function canRotateItem(stamp: StampItem): boolean {
	if (isShapeStamp(stamp)) return stamp.shapeType !== 'arrow';
	return !UPRIGHT_CATEGORIES.includes(getStampCategory(stamp));
}

/**
 * Music symbols scale around their centre, so a note stays on its staff line. Text, drawings and
 * shapes scale from their top-left corner, as in any editor: the corner opposite the handle stays
 */
export function resizesFromCorner(stamp: StampItem): boolean {
	// Same split as rotation: upright music symbols vs free items
	return canRotateItem(stamp);
}

/** Frame of an item in its own (unrotated) axes, relative to the pivot (stamp.x, stamp.y) */
export interface LocalFrame {
	pivot: Point;
	rotation: number;
	left: number;
	top: number;
	right: number;
	bottom: number;
}

interface Bounds {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
}

function textFrame(stamp: StampItem, U: number, measureCtx: StampMeasureContext) {
	if (stamp.badgeMode) {
		const bx = calculateStampBox(stamp, U, measureCtx);
		return {
			left: bx.x - stamp.x,
			top: bx.y - stamp.y,
			right: bx.x + bx.w - stamp.x,
			bottom: bx.y + bx.h - stamp.y,
		};
	}
	const lines = getStampLines(stamp, U, measureCtx);
	const fs = stamp.size * 2 * U;
	const lineH = fs * 1.25;
	const outline = stamp.strokeColor !== 'transparent' ? Math.max(2, fs / 10) / 2 : 0;
	measureCtx.save();
	measureCtx.font = getStampFont(stamp.size, U);
	measureCtx.textAlign = 'center';
	measureCtx.textBaseline = 'middle';
	let left = 0;
	let right = 0;
	let top = 0;
	let bottom = 0;
	lines.forEach((line, i) => {
		const m = measureCtx.measureText(line);
		const offY = (i - (lines.length - 1) / 2) * lineH;
		// Glyph-tight box: «D» gets equal room on every side instead of the font's em box
		left = Math.max(left, m.actualBoundingBoxLeft ?? m.width / 2);
		right = Math.max(right, m.actualBoundingBoxRight ?? m.width / 2);
		top = Math.max(top, (m.actualBoundingBoxAscent ?? fs * 0.36) - offY);
		bottom = Math.max(bottom, (m.actualBoundingBoxDescent ?? fs * 0.36) + offY);
	});
	measureCtx.restore();
	return {
		left: -left - outline,
		top: -top - outline,
		right: right + outline,
		bottom: bottom + outline,
	};
}

/** Tight frame around the item, `pad` canvas pixels away from its ink; null for arrows */
export function getLocalFrame(
	stamp: StampItem,
	U: number,
	measureCtx: StampMeasureContext,
	pad: number,
): LocalFrame | null {
	const pivot = { x: stamp.x, y: stamp.y };
	const rotation = stamp.rotation || 0;
	let half: { left: number; top: number; right: number; bottom: number };

	if (isShapeStamp(stamp)) {
		if (stamp.shapeType === 'arrow') return null;
		const lw = Math.max(1 * U, (stamp.strokeWidth || stamp.size || 2) * U) / 2;
		const isCircle = stamp.shapeType === 'circle';
		const hw =
			(isCircle
				? stamp.width
					? stamp.width / 2
					: stamp.size
				: (stamp.width || stamp.size * 2) / 2) *
				U +
			lw;
		const hh =
			(isCircle
				? stamp.height
					? stamp.height / 2
					: stamp.size
				: (stamp.height || stamp.size * 1.5) / 2) *
				U +
			lw;
		half = { left: -hw, top: -hh, right: hw, bottom: hh };
	} else if (stamp.isDrawing && stamp.rawBounds) {
		const scale = stamp.size / (stamp.initialSize || 24);
		const sw = ((stamp.strokeWidth || 4) * U) / 2;
		const hw = (stamp.rawBounds.width * scale) / 2 + sw;
		const hh = (stamp.rawBounds.height * scale) / 2 + sw;
		half = { left: -hw, top: -hh, right: hw, bottom: hh };
	} else {
		half = textFrame(stamp, U, measureCtx);
	}

	return {
		pivot,
		rotation,
		left: half.left - pad,
		top: half.top - pad,
		right: half.right + pad,
		bottom: half.bottom + pad,
	};
}

function frameCorners(f: LocalFrame): Point[] {
	const cos = Math.cos(f.rotation);
	const sin = Math.sin(f.rotation);
	return [
		[f.left, f.top],
		[f.right, f.top],
		[f.right, f.bottom],
		[f.left, f.bottom],
	].map(([lx, ly]) => ({
		x: f.pivot.x + lx * cos - ly * sin,
		y: f.pivot.y + lx * sin + ly * cos,
	}));
}

/** A corner of the item's own (unrotated) frame */
export type FrameCorner = 'tl' | 'tr' | 'br' | 'bl';

// Same order as frameCorners()
const FRAME_CORNERS: readonly FrameCorner[] = ['tl', 'tr', 'br', 'bl'];

export function oppositeCorner(corner: FrameCorner): FrameCorner {
	return FRAME_CORNERS[(FRAME_CORNERS.indexOf(corner) + 2) % 4];
}

/** Where a corner of the item's own frame is on the canvas, rotation included */
export function getFrameCorner(
	stamp: StampItem,
	U: number,
	measureCtx: StampMeasureContext,
	corner: FrameCorner,
): Point {
	const frame = getLocalFrame(stamp, U, measureCtx, 0);
	return frame ? frameCorners(frame)[FRAME_CORNERS.indexOf(corner)] : { x: stamp.x, y: stamp.y };
}

/**
 * The corner of the item's own frame that is top-left on screen now. After a half turn that is
 * the item's own bottom-right corner
 */
export function getScreenTopLeftCorner(
	stamp: StampItem,
	U: number,
	measureCtx: StampMeasureContext,
): FrameCorner {
	const frame = getLocalFrame(stamp, U, measureCtx, 0);
	if (!frame) return 'tl';
	const pts = frameCorners(frame);
	let best = 0;
	pts.forEach((p, i) => {
		if (p.x + p.y < pts[best].x + pts[best].y - 1e-6) best = i;
	});
	return FRAME_CORNERS[best];
}

/**
 * The fixed point of a corner resize: the frame corner that is top-left on screen, whatever the
 * item's rotation
 */
export function getFrameAnchor(
	stamp: StampItem,
	U: number,
	measureCtx: StampMeasureContext,
): Point {
	//! Раніше бралося «свій» лівий верхній кут: після повороту на 180° він був справа знизу
	return getFrameCorner(stamp, U, measureCtx, getScreenTopLeftCorner(stamp, U, measureCtx));
}

/**
 * The item's tight outline for area selection: the four frame corners (rotated with the item) and
 * its centre. The same frame the user sees, so «inside» means inside what is drawn
 */
export function getItemOutline(
	stamp: StampItem,
	U: number,
	measureCtx: StampMeasureContext,
): Point[] {
	const frame = getLocalFrame(stamp, U, measureCtx, 0);
	if (!frame) return getStampBoundingPoints(stamp, U, measureCtx);
	return [...frameCorners(frame), { x: stamp.x, y: stamp.y }];
}

/** Screen-aligned bounds of the item's frame, rotation included */
export function getItemBounds(
	stamp: StampItem,
	U: number,
	measureCtx: StampMeasureContext,
	canvasPxPerScreenPx = 1,
): Bounds {
	const frame = getLocalFrame(stamp, U, measureCtx, FRAME_PAD_CSS * canvasPxPerScreenPx);
	if (!frame) {
		const endX = stamp.endX ?? stamp.x + stamp.size * 3 * U;
		const endY = stamp.endY ?? stamp.y;
		return {
			minX: Math.min(stamp.x, endX),
			minY: Math.min(stamp.y, endY),
			maxX: Math.max(stamp.x, endX),
			maxY: Math.max(stamp.y, endY),
		};
	}
	const pts = frameCorners(frame);
	return {
		minX: Math.min(...pts.map((p) => p.x)),
		minY: Math.min(...pts.map((p) => p.y)),
		maxX: Math.max(...pts.map((p) => p.x)),
		maxY: Math.max(...pts.map((p) => p.y)),
	};
}

interface HandleLayout {
	resize: boolean;
	delete: boolean;
	rotate: boolean;
}

/**
 * The common layout around a screen-aligned box: move below (above near the bottom edge), delete
 * top-left, resize bottom-right, rotate bottom-left. `corners` are where the dashed lines end
 */
function layoutHandles(
	b: Bounds,
	corners: Point[],
	view: HandleView,
	layout: HandleLayout,
): ItemHandle[] {
	const k = view.canvasPxPerScreenPx > 0 ? view.canvasPxPerScreenPx : 1;
	const hit = HANDLE_HIT_RADIUS_CSS * k;
	const r = HANDLE_RADIUS_CSS * k;
	const gap = CORNER_GAP_CSS * k;
	const drop = MOVE_DROP_CSS * k;
	const cx = (b.minX + b.maxX) / 2;
	//! Кожна ручка з'єднана смужкою з найближчим кутом рамки (рамка повертається з елементом)
	const nearestCorner = (x: number, y: number): Point | undefined =>
		corners.reduce<Point | undefined>(
			(best, c) =>
				!best || Math.hypot(c.x - x, c.y - y) < Math.hypot(best.x - x, best.y - y) ? c : best,
			undefined,
		);

	// Below the item by default; above it when there is no room at the bottom of the canvas
	const below = b.maxY + drop + hit <= view.canvasHeight || b.minY - drop - hit < 0;
	const nearY = below ? b.maxY : b.minY;
	const farY = below ? b.minY : b.maxY;
	const dir = below ? 1 : -1;
	const clampX = (x: number) => Math.max(r, Math.min(view.canvasWidth - r, x));
	const clampY = (y: number) => Math.max(r, Math.min(view.canvasHeight - r, y));
	const corner = (kind: ItemHandleKind, x: number, y: number, radius: number): ItemHandle => {
		const cxx = clampX(x);
		const cyy = clampY(y);
		return { kind, x: cxx, y: cyy, radius, hitRadius: hit, stemFrom: nearestCorner(cxx, cyy) };
	};

	const handles: ItemHandle[] = [
		{
			kind: 'move',
			x: clampX(cx),
			y: clampY(nearY + dir * drop),
			radius: MOVE_HANDLE_RADIUS_CSS * k,
			hitRadius: hit,
			stemFrom: { x: clampX(cx), y: nearY },
		},
	];
	if (layout.delete) {
		handles.push(corner('delete', b.minX - gap, farY - dir * gap, DELETE_RADIUS_CSS * k));
	}
	if (layout.resize) handles.push(corner('resize', b.maxX + gap, nearY + dir * gap, r));
	if (layout.rotate) handles.push(corner('rotate', b.minX - gap, nearY + dir * gap, r));
	return handles;
}

/** Handles of the active item, in canvas pixels */
export function getItemHandles(
	stamp: StampItem,
	U: number,
	measureCtx: StampMeasureContext,
	view: HandleView,
): ItemHandle[] {
	const k = view.canvasPxPerScreenPx > 0 ? view.canvasPxPerScreenPx : 1;
	const b = getItemBounds(stamp, U, measureCtx, k);
	const frame = getLocalFrame(stamp, U, measureCtx, FRAME_PAD_CSS * k);
	const corners = frame ? frameCorners(frame) : [];
	const isArrow = isShapeStamp(stamp) && stamp.shapeType === 'arrow';
	const handles = layoutHandles(b, corners, view, {
		delete: true,
		resize: !isArrow,
		rotate: canRotateItem(stamp),
	});

	if (isArrow) {
		const hit = HANDLE_HIT_RADIUS_CSS * k;
		const r = HANDLE_RADIUS_CSS * k;
		const clampX = (x: number) => Math.max(r, Math.min(view.canvasWidth - r, x));
		const clampY = (y: number) => Math.max(r, Math.min(view.canvasHeight - r, y));
		const endR = ARROW_END_RADIUS_CSS * k;
		const endX = stamp.endX ?? stamp.x + stamp.size * 3 * U;
		const endY = stamp.endY ?? stamp.y;
		const len = Math.hypot(endX - stamp.x, endY - stamp.y);
		const ux = len > 0 ? (endX - stamp.x) / len : 1;
		const uy = len > 0 ? (endY - stamp.y) / len : 0;
		//! Ручки стоять за кінцями стрілки: торкаються її, але не закривають
		const reach = endR + Math.max(1 * U, (stamp.strokeWidth || stamp.size || 2) * U) / 2;
		handles.push(
			{
				kind: 'arrow-start',
				x: clampX(stamp.x - ux * reach),
				y: clampY(stamp.y - uy * reach),
				radius: endR,
				hitRadius: hit,
			},
			{
				kind: 'arrow-end',
				x: clampX(endX + ux * reach),
				y: clampY(endY + uy * reach),
				radius: endR,
				hitRadius: hit,
			},
		);
	}
	return handles;
}

/** Screen-aligned box around every item of a group: the union of their frames */
export function getGroupBounds(
	stamps: StampItem[],
	U: number,
	measureCtx: StampMeasureContext,
	canvasPxPerScreenPx = 1,
): Bounds | null {
	if (stamps.length === 0) return null;
	const all = stamps.map((s) => getItemBounds(s, U, measureCtx, canvasPxPerScreenPx));
	return {
		minX: Math.min(...all.map((b) => b.minX)),
		minY: Math.min(...all.map((b) => b.minY)),
		maxX: Math.max(...all.map((b) => b.maxX)),
		maxY: Math.max(...all.map((b) => b.maxY)),
	};
}

/** A group can turn only when every item in it can (notes stay upright, arrows have ends) */
export function canRotateGroup(stamps: StampItem[]): boolean {
	return stamps.length > 0 && stamps.every(canRotateItem);
}

/**
 * Handles of a selected group: the same layout as for one item, around the group's box.
 * One logic for one item and for many
 */
export function getGroupHandles(
	stamps: StampItem[],
	U: number,
	measureCtx: StampMeasureContext,
	view: HandleView,
): ItemHandle[] {
	const k = view.canvasPxPerScreenPx > 0 ? view.canvasPxPerScreenPx : 1;
	const inner = getGroupBounds(stamps, U, measureCtx, k);
	if (!inner) return [];
	const pad = FRAME_PAD_CSS * k;
	const b = {
		minX: inner.minX - pad,
		minY: inner.minY - pad,
		maxX: inner.maxX + pad,
		maxY: inner.maxY + pad,
	};
	const corners = [
		{ x: b.minX, y: b.minY },
		{ x: b.maxX, y: b.minY },
		{ x: b.maxX, y: b.maxY },
		{ x: b.minX, y: b.maxY },
	];
	return layoutHandles(b, corners, view, {
		delete: true,
		resize: true,
		rotate: canRotateGroup(stamps),
	});
}

export interface RotateOrbit {
	/** Distance from the pivot to the rotate handle when it was grabbed */
	radius: number;
	/** Handle angle minus finger angle at the grab, so the handle does not jump to the finger */
	angleOffset: number;
}

/**
 * Where the rotate handle is drawn while turning: on a circle around the pivot, at the finger's
 * angle. It turns with the item, neither stuck in place nor jumping under the finger
 */
export function getRotateOrbitPoint(pivot: Point, finger: Point, orbit: RotateOrbit): Point {
	const angle = Math.atan2(finger.y - pivot.y, finger.x - pivot.x) + orbit.angleOffset;
	return {
		x: pivot.x + Math.cos(angle) * orbit.radius,
		y: pivot.y + Math.sin(angle) * orbit.radius,
	};
}

/** The handle under the pointer; when touch zones overlap, the nearest centre wins */
export function hitItemHandle(pt: Point, handles: ItemHandle[]): ItemHandle | null {
	let best: ItemHandle | null = null;
	let bestDist = Infinity;
	for (const h of handles) {
		const d = Math.hypot(pt.x - h.x, pt.y - h.y);
		if (d <= h.hitRadius && d < bestDist) {
			best = h;
			bestDist = d;
		}
	}
	return best;
}

// Lucide icon paths (24×24), the same icons as in the toolbar
const ICON_PATHS: Record<'move' | 'resize' | 'rotate' | 'delete', string[]> = {
	move: [
		'M12 2v20',
		'm15 19-3 3-3-3',
		'm19 9 3 3-3 3',
		'M2 12h20',
		'm5 9-3 3 3 3',
		'm9 5 3-3 3 3',
	],
	resize: ['M19 13v6h-6', 'M5 11V5h6', 'm5 5 14 14'],
	rotate: ['M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8', 'M21 3v5h-5'],
	delete: [
		'M3 6h18',
		'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6',
		'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2',
	],
};
let iconCache: Partial<Record<keyof typeof ICON_PATHS, Path2D[]>> = {};

function getIcon(kind: keyof typeof ICON_PATHS): Path2D[] {
	if (typeof Path2D === 'undefined') return [];
	const cached = iconCache[kind];
	if (cached) return cached;
	const paths = ICON_PATHS[kind].map((d) => new Path2D(d));
	iconCache = { ...iconCache, [kind]: paths };
	return paths;
}

function drawIcon(ctx: CanvasDrawingContext, h: ItemHandle): void {
	if (h.kind === 'arrow-start' || h.kind === 'arrow-end') return;
	const paths = getIcon(h.kind);
	if (paths.length === 0) return;
	// The icon fills ~60% of the circle; 24 is the Lucide viewBox
	const s = (h.radius * 1.2) / 24;
	ctx.save();
	ctx.translate(h.x - 12 * s, h.y - 12 * s);
	ctx.scale(s, s);
	ctx.strokeStyle = '#ffffff';
	ctx.lineWidth = 2.4;
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	paths.forEach((p) => ctx.stroke(p));
	ctx.restore();
}

function drawHandle(ctx: CanvasDrawingContext, h: ItemHandle, k: number): void {
	const theme = getCanvasThemeColors();
	const isArrowEnd = h.kind === 'arrow-start' || h.kind === 'arrow-end';
	ctx.beginPath();
	ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
	ctx.fillStyle = isArrowEnd ? '#ffffff' : h.kind === 'delete' ? DELETE_COLOR : theme.primary;
	ctx.fill();
	ctx.strokeStyle = isArrowEnd ? theme.border : '#ffffff';
	ctx.lineWidth = (isArrowEnd ? 2 : 1.5) * k;
	ctx.stroke();
	drawIcon(ctx, h);
}

/** Dashed rounded frame around the active item, rotated with it */
/** Grey frame of a stamp that is only placed: the panels set the next stamp, not this one */
const PLACED_FRAME_COLOR = 'rgba(128, 132, 140, 0.9)';

export function drawItemFrame(
	ctx: CanvasDrawingContext,
	stamp: StampItem,
	U: number,
	view: HandleView,
	/** `placed`: grey, the stamp is not edited by the panels; `edited`: accent, it is */
	tone: 'edited' | 'placed' = 'edited',
): void {
	const k = view.canvasPxPerScreenPx > 0 ? view.canvasPxPerScreenPx : 1;
	const f = getLocalFrame(stamp, U, ctx, FRAME_PAD_CSS * k);
	if (!f) return;
	const w = f.right - f.left;
	const h = f.bottom - f.top;
	ctx.save();
	ctx.translate(f.pivot.x, f.pivot.y);
	ctx.rotate(f.rotation);
	ctx.beginPath();
	if (typeof ctx.roundRect === 'function') {
		ctx.roundRect(f.left, f.top, w, h, Math.min(FRAME_RADIUS_CSS * k, w / 2, h / 2));
	} else {
		ctx.rect(f.left, f.top, w, h);
	}
	ctx.setLineDash([5 * k, 4 * k]);
	//! Сіра рамка — штамп лише поставлений; синя — його редагують панелі (197)
	ctx.strokeStyle = tone === 'placed' ? PLACED_FRAME_COLOR : getCanvasThemeColors().border;
	ctx.lineWidth = 1.5 * k;
	ctx.stroke();
	ctx.restore();
}

/** Frame of a selected group: thin frames of its items and one dashed box around them all */
export function drawGroupFrame(
	ctx: CanvasDrawingContext,
	stamps: StampItem[],
	U: number,
	view: HandleView,
): void {
	const k = view.canvasPxPerScreenPx > 0 ? view.canvasPxPerScreenPx : 1;
	const theme = getCanvasThemeColors();
	ctx.save();
	ctx.setLineDash([3 * k, 3 * k]);
	ctx.strokeStyle = theme.subtleRuler;
	ctx.lineWidth = 1 * k;
	for (const s of stamps) {
		const pts = getItemOutline(s, U, ctx);
		if (pts.length < 4) continue;
		ctx.beginPath();
		ctx.moveTo(pts[0].x, pts[0].y);
		for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
		ctx.closePath();
		ctx.stroke();
	}
	ctx.restore();

	const inner = getGroupBounds(stamps, U, ctx, k);
	if (!inner) return;
	const pad = FRAME_PAD_CSS * k;
	const x = inner.minX - pad;
	const y = inner.minY - pad;
	const w = inner.maxX - inner.minX + pad * 2;
	const h = inner.maxY - inner.minY + pad * 2;
	ctx.save();
	ctx.beginPath();
	if (typeof ctx.roundRect === 'function') {
		ctx.roundRect(x, y, w, h, Math.min(FRAME_RADIUS_CSS * k, w / 2, h / 2));
	} else {
		ctx.rect(x, y, w, h);
	}
	ctx.setLineDash([5 * k, 4 * k]);
	ctx.strokeStyle = theme.border;
	ctx.lineWidth = 1.5 * k;
	ctx.stroke();
	ctx.restore();
}

/**
 * Draws the handles of the active item. While one is being dragged only that handle is shown,
 * so nothing else hides where the item lands; the rotate handle is drawn at `grabbedAt`
 */
export function drawItemHandles(
	ctx: CanvasDrawingContext,
	handles: ItemHandle[],
	view: HandleView,
	grabbed: ItemHandleKind | null,
	grabbedAt: Point | null = null,
): void {
	const k = view.canvasPxPerScreenPx > 0 ? view.canvasPxPerScreenPx : 1;
	ctx.save();
	ctx.setLineDash([]);
	for (const h of handles) {
		if (grabbed && h.kind !== grabbed) continue;
		if (h.stemFrom && !grabbed) {
			//! Смужки пунктирні, як рамка; від кошика — червона
			ctx.beginPath();
			ctx.moveTo(h.stemFrom.x, h.stemFrom.y);
			ctx.lineTo(h.x, h.y);
			ctx.setLineDash([4 * k, 3 * k]);
			ctx.strokeStyle = h.kind === 'delete' ? DELETE_COLOR : getCanvasThemeColors().border;
			ctx.lineWidth = 1.5 * k;
			ctx.stroke();
			ctx.setLineDash([]);
		}
		//! Ручка повороту ходить по колу за пальцем (grabbedAt рахує canvas-stage)
		drawHandle(ctx, grabbed && grabbedAt ? { ...h, x: grabbedAt.x, y: grabbedAt.y } : h, k);
	}
	ctx.restore();
}
