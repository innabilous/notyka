import {
	BoundingBox,
	Point,
	RulerItem,
	SelectionMode,
	SelectionShape,
	SnapGuide,
	StampItem,
	StampMeasureContext,
} from '@/types/editor.types';
import { getStampFont } from '@/helpers/stamp.helpers';
import {
	computePointsAABB,
	doAABBsOverlap,
	doSegmentsIntersect,
	getShapeRotateHandleCoords,
	isAABBInside,
	isPointInPolygon,
} from '@/helpers/geometry.helpers';
import { getRulerDeleteCoords, isStampAttachedToRuler } from '@/helpers/ruler.helpers';

let trashPaths: Path2D[] | null = null;
let rotatePaths: Path2D[] | null = null;

export interface CanvasThemeColors {
	primary: string;
	border: string;
	subtle: string;
	subtleRuler: string;
	guide: string;
	badge: string;
}

let cachedThemeColors: CanvasThemeColors | null = null;

export function invalidateCanvasThemeCache(): void {
	cachedThemeColors = null;
}

export function getCanvasThemeColors(): CanvasThemeColors {
	if (cachedThemeColors) return cachedThemeColors;

	if (typeof window !== 'undefined') {
		const docStyle = getComputedStyle(document.documentElement);
		const accent = docStyle.getPropertyValue('--accent')?.trim();
		if (accent) {
			cachedThemeColors = {
				primary: accent,
				border: accent,
				subtle: `color-mix(in srgb, ${accent} 16%, transparent)`,
				subtleRuler: `color-mix(in srgb, ${accent} 45%, transparent)`,
				guide: accent,
				badge: accent,
			};
			return cachedThemeColors;
		}
	}
	cachedThemeColors = {
		primary: '#3b82f6',
		border: '#3b82f6',
		subtle: 'rgba(59, 130, 246, 0.16)',
		subtleRuler: 'rgba(59, 130, 246, 0.45)',
		guide: '#3b82f6',
		badge: '#2563eb',
	};
	return cachedThemeColors;
}

function getTrashPaths(): Path2D[] {
	if (!trashPaths && typeof Path2D !== 'undefined') {
		trashPaths = [
			'M3 6h18',
			'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6',
			'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2',
			'M10 11v6',
			'M14 11v6',
		].map((d) => new Path2D(d));
	}
	return trashPaths ?? [];
}

function getRotatePaths(): Path2D[] {
	if (!rotatePaths && typeof Path2D !== 'undefined') {
		rotatePaths = ['M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8', 'M21 3v5h-5'].map(
			(d) => new Path2D(d),
		);
	}
	return rotatePaths ?? [];
}

export interface TrashButtonContext {
	beginPath(): void;
	arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
	fill(): void;
	stroke(path?: Path2D): void;
	save(): void;
	restore(): void;
	translate(x: number, y: number): void;
	scale(x: number, y: number): void;
	fillStyle: string | CanvasGradient | CanvasPattern;
	strokeStyle: string | CanvasGradient | CanvasPattern;
	lineWidth: number;
	lineCap: CanvasLineCap;
	lineJoin: CanvasLineJoin;
}

export interface CanvasDrawingContext extends StampMeasureContext, TrashButtonContext {
	closePath(): void;
	moveTo(x: number, y: number): void;
	lineTo(x: number, y: number): void;
	rect(x: number, y: number, w: number, h: number): void;
	fillRect(x: number, y: number, w: number, h: number): void;
	roundRect?(x: number, y: number, w: number, h: number, radii?: number | number[]): void;
	ellipse(
		x: number,
		y: number,
		radiusX: number,
		radiusY: number,
		rotation: number,
		startAngle: number,
		endAngle: number,
		counterclockwise?: boolean,
	): void;
	fillText(text: string, x: number, y: number, maxWidth?: number): void;
	strokeText(text: string, x: number, y: number, maxWidth?: number): void;
	strokeRect(x: number, y: number, w: number, h: number): void;
	setLineDash(segments: number[]): void;
	rotate(angle: number): void;
}

//! Винесена функція малювання кнопки кошика (Task 090 / A-8)
export function drawTrashButton(ctx: TrashButtonContext, center: Point, U: number): void {
	ctx.beginPath();
	ctx.arc(center.x, center.y, 8.5 * U, 0, Math.PI * 2);
	ctx.fillStyle = '#ef4444';
	ctx.fill();
	ctx.strokeStyle = '#ffffff';
	ctx.lineWidth = 1.5 * U;
	ctx.stroke();

	const paths = getTrashPaths();
	if (paths.length > 0) {
		ctx.save();
		const k = (9 * U) / 24;
		ctx.translate(center.x - 12 * k, center.y - 12 * k);
		ctx.scale(k, k);
		ctx.strokeStyle = '#ffffff';
		ctx.lineWidth = 2.2;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		paths.forEach((pth) => ctx.stroke(pth));
		ctx.restore();
	}
}

export function getStampLines(stamp: StampItem, U: number, ctx: StampMeasureContext): string[] {
	ctx.save();
	ctx.font = getStampFont(stamp.size, U);

	const maxLineWidth = Math.max(
		100 * U,
		ctx.canvas && ctx.canvas.width > 0 ? ctx.canvas.width - 48 * U : 600 * U,
	);

	const rawLines = String(stamp.text).split('\n');
	const lines: string[] = [];

	for (const rawLine of rawLines) {
		const words = rawLine.split(' ');
		if (words.length <= 1) {
			lines.push(rawLine);
			continue;
		}

		let currentLine = words[0];
		for (let i = 1; i < words.length; i++) {
			const word = words[i];
			const testLine = `${currentLine} ${word}`;
			if (ctx.measureText(testLine).width <= maxLineWidth) {
				currentLine = testLine;
			} else {
				lines.push(currentLine);
				currentLine = word;
			}
		}
		lines.push(currentLine);
	}

	ctx.restore();
	return lines;
}

export function calculateStampBox(
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): BoundingBox {
	if (stamp.category === 'shapes' || stamp.shapeType) {
		const pad = 8 * U;
		if (stamp.shapeType === 'arrow') {
			const p1 = { x: stamp.x, y: stamp.y };
			const p2 = {
				x: stamp.endX ?? stamp.x + stamp.size * 3 * U,
				y: stamp.endY ?? stamp.y,
			};
			const minX = Math.min(p1.x, p2.x) - pad;
			const minY = Math.min(p1.y, p2.y) - pad;
			const maxX = Math.max(p1.x, p2.x) + pad;
			const maxY = Math.max(p1.y, p2.y) + pad;
			return {
				x: minX,
				y: minY,
				w: Math.max(20 * U, maxX - minX),
				h: Math.max(20 * U, maxY - minY),
			};
		}
		if (stamp.shapeType === 'circle') {
			const rx = (stamp.width ? stamp.width / 2 : stamp.size) * U;
			const ry = (stamp.height ? stamp.height / 2 : stamp.size) * U;
			return {
				x: stamp.x - rx - pad,
				y: stamp.y - ry - pad,
				w: (rx + pad) * 2,
				h: (ry + pad) * 2,
			};
		}
		const w = (stamp.width || stamp.size * 2) * U;
		const h = (stamp.height || stamp.size * 1.5) * U;
		return {
			x: stamp.x - w / 2 - pad,
			y: stamp.y - h / 2 - pad,
			w: w + pad * 2,
			h: h + pad * 2,
		};
	}

	if (stamp.isDrawing && stamp.rawBounds) {
		const scale = stamp.size / (stamp.initialSize || 24);
		const sw = (stamp.strokeWidth || 4) * U;
		const pad = 10 * U;
		const halfW = (stamp.rawBounds.width * scale) / 2 + sw / 2;
		const halfH = (stamp.rawBounds.height * scale) / 2 + sw / 2;
		return {
			x: stamp.x - halfW - pad,
			y: stamp.y - halfH - pad,
			w: (halfW + pad) * 2,
			h: (halfH + pad) * 2,
		};
	}

	const lines = getStampLines(stamp, U, ctx);
	ctx.save();
	ctx.font = getStampFont(stamp.size, U);
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';

	let maxW = 0;
	lines.forEach((line) => {
		const m = ctx.measureText(line);
		const l = m.actualBoundingBoxLeft ?? m.width / 2;
		const r = m.actualBoundingBoxRight ?? m.width / 2;
		const w = Math.max(m.width, l + r);
		if (w > maxW) maxW = w;
	});
	ctx.restore();

	const fs = stamp.size * 2 * U;
	const lineH = fs * 1.25;
	const totalH = fs + (lines.length - 1) * lineH;
	const pad = fs * 0.22;
	const outline = stamp.strokeColor !== 'transparent' ? Math.max(2, fs / 10) / 2 : 0;

	const halfW = maxW / 2;
	const halfH = totalH / 2;

	const x0 = stamp.x - halfW - outline - pad;
	const x1 = stamp.x + halfW + outline + pad;
	const y0 = stamp.y - halfH - outline - pad;
	const y1 = stamp.y + halfH + outline + pad;

	return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function getStampBoxOffsets(
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): { left: number; right: number; top: number; bottom: number } {
	const bx = calculateStampBox(stamp, U, ctx);
	return {
		left: stamp.x - bx.x,
		right: bx.x + bx.w - stamp.x,
		top: stamp.y - bx.y,
		bottom: bx.y + bx.h - stamp.y,
	};
}

export function clampStampPosition(
	x: number,
	y: number,
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): { x: number; y: number } {
	const canvasW = ctx.canvas?.width ?? 10000;
	const canvasH = ctx.canvas?.height ?? 10000;

	if (stamp.category === 'shapes' || stamp.shapeType) {
		const lw = Math.max(1 * U, (stamp.strokeWidth || stamp.size || 2) * U);
		const halfLw = lw / 2;

		if (stamp.shapeType === 'arrow') {
			const p1 = { x: stamp.x, y: stamp.y };
			const p2 = {
				x: stamp.endX ?? stamp.x + stamp.size * 3 * U,
				y: stamp.endY ?? stamp.y,
			};
			const dx = p2.x - p1.x;
			const dy = p2.y - p1.y;
			const len = Math.hypot(dx, dy);
			const angle = Math.atan2(dy, dx);
			const baseHeadLen = Math.max(12 * U, lw * 4.5);
			const headLen = Math.min(len * 0.45, baseHeadLen);
			const headAngle = Math.PI / 6;
			const w1x = p2.x - headLen * Math.cos(angle - headAngle);
			const w1y = p2.y - headLen * Math.sin(angle - headAngle);
			const w2x = p2.x - headLen * Math.cos(angle + headAngle);
			const w2y = p2.y - headLen * Math.sin(angle + headAngle);

			const minRelX = Math.min(0, dx, w1x - p1.x, w2x - p1.x) - halfLw;
			const maxRelX = Math.max(0, dx, w1x - p1.x, w2x - p1.x) + halfLw;
			const minRelY = Math.min(0, dy, w1y - p1.y, w2y - p1.y) - halfLw;
			const maxRelY = Math.max(0, dy, w1y - p1.y, w2y - p1.y) + halfLw;

			const minX = -minRelX;
			const maxX = canvasW - maxRelX;
			const minY = -minRelY;
			const maxY = canvasH - maxRelY;

			const clampedX = maxX >= minX ? Math.max(minX, Math.min(maxX, x)) : canvasW / 2;
			const clampedY = maxY >= minY ? Math.max(minY, Math.min(maxY, y)) : canvasH / 2;
			return { x: clampedX, y: clampedY };
		}

		const rot = stamp.rotation || 0;
		const w = (stamp.width || stamp.size * 2) * U;
		const h = (stamp.height || stamp.size * 1.5) * U;

		let projW: number;
		let projH: number;

		if (stamp.shapeType === 'circle') {
			const rx = w / 2;
			const ry = h / 2;
			const cos = Math.cos(rot);
			const sin = Math.sin(rot);
			projW = Math.sqrt((rx * cos) ** 2 + (ry * sin) ** 2) + halfLw;
			projH = Math.sqrt((rx * sin) ** 2 + (ry * cos) ** 2) + halfLw;
		} else {
			const absCos = Math.abs(Math.cos(rot));
			const absSin = Math.abs(Math.sin(rot));
			projW = (w / 2) * absCos + (h / 2) * absSin + halfLw;
			projH = (w / 2) * absSin + (h / 2) * absCos + halfLw;
		}

		const minX = projW;
		const maxX = canvasW - projW;
		const minY = projH;
		const maxY = canvasH - projH;

		const clampedX = maxX >= minX ? Math.max(minX, Math.min(maxX, x)) : canvasW / 2;
		const clampedY = maxY >= minY ? Math.max(minY, Math.min(maxY, y)) : canvasH / 2;
		return { x: clampedX, y: clampedY };
	}

	const offsets = getStampBoxOffsets(stamp, U, ctx);
	const sideMargin = 7 * U;
	const topBottomMargin = 2 * U;

	const minX = offsets.left + sideMargin;
	const rawMaxX = canvasW - offsets.right - sideMargin;
	const minY = offsets.top + topBottomMargin;
	const rawMaxY = canvasH - offsets.bottom - topBottomMargin;

	const clampedX = rawMaxX >= minX ? Math.max(minX, Math.min(rawMaxX, x)) : canvasW / 2;
	const clampedY = rawMaxY >= minY ? Math.max(minY, Math.min(rawMaxY, y)) : canvasH / 2;

	return { x: clampedX, y: clampedY };
}

export function getHandleCoords(
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): { x: number; y: number; radius: number; isFlipped: boolean } {
	const bx = calculateStampBox(stamp, U, ctx);
	const canvasH = ctx.canvas?.height ?? 10000;
	const canvasW = ctx.canvas?.width ?? 10000;
	const radius = 14 * U;

	const spaceBelow = canvasH - (bx.y + bx.h);
	const spaceAbove = bx.y;
	const neededSpace = 24 * U + radius + 4 * U;

	const isFlipped = spaceBelow < neededSpace && spaceAbove >= neededSpace;
	const rawY = isFlipped ? bx.y - 24 * U : bx.y + bx.h + 24 * U;

	const y = Math.max(radius + 4 * U, Math.min(canvasH - radius - 4 * U, rawY));
	const x = Math.max(radius + 4 * U, Math.min(canvasW - radius - 4 * U, stamp.x));

	return { x, y, radius, isFlipped };
}

export function getDeleteCoords(
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): { x: number; y: number; radius: number } {
	const canvasH = ctx.canvas?.height ?? 10000;
	const canvasW = ctx.canvas?.width ?? 10000;
	const radius = 9 * U;

	const bx = calculateStampBox(stamp, U, ctx);
	const spaceAbove = bx.y;
	const spaceBelow = canvasH - (bx.y + bx.h);
	const neededSpace = 15 * U + radius + 4 * U;

	if (stamp.category === 'shapes' || stamp.shapeType) {
		if (stamp.shapeType === 'arrow') {
			const p1 = { x: stamp.x, y: stamp.y };
			const p2 = { x: stamp.endX ?? stamp.x + stamp.size * 3 * U, y: stamp.endY ?? stamp.y };
			const minY = Math.min(p1.y, p2.y);
			const maxY = Math.max(p1.y, p2.y);
			const midX = (p1.x + p2.x) / 2;
			const targetX = Math.max(radius + 4 * U, Math.min(canvasW - radius - 4 * U, midX));
			if (minY >= neededSpace) {
				return { x: targetX, y: Math.max(radius + 2 * U, minY - 13 * U), radius };
			}
			return { x: targetX, y: Math.min(canvasH - radius - 2 * U, maxY + 13 * U), radius };
		}

		const rot = stamp.rotation || 0;
		const w = (stamp.width || stamp.size * 2) * U;
		const h = (stamp.height || stamp.size * 1.5) * U;
		const cos = Math.cos(rot);
		const sin = Math.sin(rot);
		const toC = (lx: number, ly: number) => ({
			x: stamp.x + lx * cos - ly * sin,
			y: stamp.y + lx * sin + ly * cos,
		});
		const c1 = toC(-w / 2, -h / 2);
		const c2 = toC(w / 2, -h / 2);
		const c3 = toC(w / 2, h / 2);
		const c4 = toC(-w / 2, h / 2);
		const minY = Math.min(c1.y, c2.y, c3.y, c4.y);
		const maxY = Math.max(c1.y, c2.y, c3.y, c4.y);
		const targetX = Math.max(radius + 4 * U, Math.min(canvasW - radius - 4 * U, stamp.x));

		if (minY >= neededSpace) {
			return { x: targetX, y: Math.max(radius + 2 * U, minY - 13 * U), radius };
		}
		return { x: targetX, y: Math.min(canvasH - radius - 2 * U, maxY + 13 * U), radius };
	}

	const handle = getHandleCoords(stamp, U, ctx);

	if (handle.isFlipped) {
		if (spaceBelow >= neededSpace) {
			const x = Math.max(radius + 4 * U, Math.min(canvasW - radius - 4 * U, stamp.x));
			const y = Math.min(canvasH - radius - 2 * U, bx.y + bx.h + 15 * U);
			return { x, y, radius };
		}
		const offset = 26 * U;
		const preferRight = handle.x + offset + radius <= canvasW - 4 * U;
		const rawX = preferRight ? handle.x + offset : handle.x - offset;
		const x = Math.max(radius + 4 * U, Math.min(canvasW - radius - 4 * U, rawX));
		const y = handle.y;
		return { x, y, radius };
	}

	if (spaceAbove >= neededSpace) {
		const x = Math.max(radius + 4 * U, Math.min(canvasW - radius - 4 * U, stamp.x));
		const y = Math.max(radius + 2 * U, bx.y - 15 * U);
		return { x, y, radius };
	}

	const offset = 26 * U;
	const preferRight = handle.x + offset + radius <= canvasW - 4 * U;
	const rawX = preferRight ? handle.x + offset : handle.x - offset;
	const x = Math.max(radius + 4 * U, Math.min(canvasW - radius - 4 * U, rawX));
	const y = handle.y;
	return { x, y, radius };
}

export function getResizeHandleCoords(
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): {
	left: { x: number; y: number; radius: number; hitRadius: number };
	right: { x: number; y: number; radius: number; hitRadius: number };
} {
	if (stamp.shapeType === 'arrow') {
		const p1 = { x: stamp.x, y: stamp.y };
		const p2 = {
			x: stamp.endX ?? stamp.x + stamp.size * 3 * U,
			y: stamp.endY ?? stamp.y,
		};
		const radius = Math.max(5 * U, 5);
		const hitRadius = Math.max(16 * U, 16);
		return {
			left: { x: p1.x, y: p1.y, radius, hitRadius },
			right: { x: p2.x, y: p2.y, radius, hitRadius },
		};
	}

	const bx = calculateStampBox(stamp, U, ctx);
	const cy = bx.y + bx.h / 2;
	const radius = Math.min(6 * U, Math.max(2.5 * U, bx.h * 0.25));
	const hitRadius = Math.max(12 * U, 12);
	return {
		left: { x: bx.x, y: cy, radius, hitRadius },
		right: { x: bx.x + bx.w, y: cy, radius, hitRadius },
	};
}

export function isPointInResizeHandle(
	p: Point,
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): 'left' | 'right' | null {
	const handles = getResizeHandleCoords(stamp, U, ctx);

	if (stamp.shapeType === 'arrow') {
		const dlx = p.x - handles.left.x;
		const dly = p.y - handles.left.y;
		if (dlx * dlx + dly * dly <= handles.left.hitRadius * handles.left.hitRadius) {
			return 'left';
		}
		const drx = p.x - handles.right.x;
		const dry = p.y - handles.right.y;
		if (drx * drx + dry * dry <= handles.right.hitRadius * handles.right.hitRadius) {
			return 'right';
		}
		return null;
	}

	const bx = calculateStampBox(stamp, U, ctx);
	const maxInward = Math.min(bx.w * 0.15, 4 * U);

	if (p.x <= bx.x + maxInward) {
		const dlx = p.x - handles.left.x;
		const dly = p.y - handles.left.y;
		if (dlx * dlx + dly * dly <= handles.left.hitRadius * handles.left.hitRadius) {
			return 'left';
		}
	}

	if (p.x >= bx.x + bx.w - maxInward) {
		const drx = p.x - handles.right.x;
		const dry = p.y - handles.right.y;
		if (drx * drx + dry * dry <= handles.right.hitRadius * handles.right.hitRadius) {
			return 'right';
		}
	}

	return null;
}

export function isPointInRotateHandle(
	p: Point,
	stamp: StampItem,
	U: number,
	ctx?: StampMeasureContext | null,
): boolean {
	if (stamp.category !== 'shapes' || stamp.shapeType === 'arrow') return false;
	const canvasW = ctx?.canvas?.width ?? 10000;
	const canvasH = ctx?.canvas?.height ?? 10000;
	const rotInfo = getShapeRotateHandleCoords(stamp, U, canvasW, canvasH);
	const hitRadius = Math.max(16 * U, 16);
	const dx = p.x - rotInfo.x;
	const dy = p.y - rotInfo.y;
	return dx * dx + dy * dy <= hitRadius * hitRadius;
}

export function isPointInStamp(
	p: Point,
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): boolean {
	if (stamp.category === 'shapes' || stamp.shapeType) {
		const pad = 12 * U;
		if (stamp.shapeType === 'arrow') {
			const p1 = { x: stamp.x, y: stamp.y };
			const p2 = {
				x: stamp.endX ?? stamp.x + stamp.size * 3 * U,
				y: stamp.endY ?? stamp.y,
			};
			const dx = p2.x - p1.x;
			const dy = p2.y - p1.y;
			const lenSq = dx * dx + dy * dy;
			if (lenSq === 0) return Math.hypot(p.x - p1.x, p.y - p1.y) <= pad;
			const t = Math.max(0, Math.min(1, ((p.x - p1.x) * dx + (p.y - p1.y) * dy) / lenSq));
			const projX = p1.x + t * dx;
			const projY = p1.y + t * dy;
			return Math.hypot(p.x - projX, p.y - projY) <= Math.max(pad, 14 * U);
		}

		const rot = stamp.rotation || 0;
		const cos = Math.cos(-rot);
		const sin = Math.sin(-rot);
		const dx = p.x - stamp.x;
		const dy = p.y - stamp.y;
		const lx = dx * cos - dy * sin;
		const ly = dx * sin + dy * cos;

		if (stamp.shapeType === 'circle') {
			const rx = (stamp.width ? stamp.width / 2 : stamp.size) * U + pad;
			const ry = (stamp.height ? stamp.height / 2 : stamp.size) * U + pad;
			const ex = lx / rx;
			const ey = ly / ry;
			return ex * ex + ey * ey <= 1;
		}
		const w = (stamp.width || stamp.size * 2) * U;
		const h = (stamp.height || stamp.size * 1.5) * U;
		return Math.abs(lx) <= w / 2 + pad && Math.abs(ly) <= h / 2 + pad;
	}

	const bx = calculateStampBox(stamp, U, ctx);
	return p.x >= bx.x && p.x <= bx.x + bx.w && p.y >= bx.y && p.y <= bx.y + bx.h;
}

/**
 * Checks whether a point hits the inner core of a stamp.
 * Used by the eraser so moving nearby does not accidentally delete the whole stamp.
 */
export function isPointInStampCenter(
	p: Point,
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): boolean {
	if (stamp.category === 'shapes' || stamp.shapeType) {
		if (stamp.shapeType === 'arrow') {
			const p1 = { x: stamp.x, y: stamp.y };
			const p2 = {
				x: stamp.endX ?? stamp.x + stamp.size * 3 * U,
				y: stamp.endY ?? stamp.y,
			};
			const midX = (p1.x + p2.x) / 2;
			const midY = (p1.y + p2.y) / 2;
			const radius = Math.max(4 * U, 0.25 * Math.hypot(p2.x - p1.x, p2.y - p1.y));
			return Math.hypot(p.x - midX, p.y - midY) <= radius;
		}

		const rot = stamp.rotation || 0;
		const cos = Math.cos(-rot);
		const sin = Math.sin(-rot);
		const dx = p.x - stamp.x;
		const dy = p.y - stamp.y;
		const lx = dx * cos - dy * sin;
		const ly = dx * sin + dy * cos;

		if (stamp.shapeType === 'circle') {
			const rx = (stamp.width ? stamp.width / 2 : stamp.size) * U * 0.4;
			const ry = (stamp.height ? stamp.height / 2 : stamp.size) * U * 0.4;
			if (rx <= 0 || ry <= 0) return false;
			const ex = lx / rx;
			const ey = ly / ry;
			return ex * ex + ey * ey <= 1;
		}
		const w = (stamp.width || stamp.size * 2) * U * 0.4;
		const h = (stamp.height || stamp.size * 1.5) * U * 0.4;
		return Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2;
	}

	const bx = calculateStampBox(stamp, U, ctx);
	const insetX = bx.w * 0.25;
	const insetY = bx.h * 0.25;
	return (
		p.x >= bx.x + insetX &&
		p.x <= bx.x + bx.w - insetX &&
		p.y >= bx.y + insetY &&
		p.y <= bx.y + bx.h - insetY
	);
}

export function isPointInStampBounds(
	p: Point,
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): boolean {
	if (stamp.category === 'shapes' || stamp.shapeType) {
		const pad = 10 * U;
		const lw = Math.max(1 * U, (stamp.strokeWidth || stamp.size || 2) * U);
		if (stamp.shapeType === 'arrow') {
			const p1 = { x: stamp.x, y: stamp.y };
			const p2 = {
				x: stamp.endX ?? stamp.x + stamp.size * 3 * U,
				y: stamp.endY ?? stamp.y,
			};
			const minX = Math.min(p1.x, p2.x) - pad - lw;
			const maxX = Math.max(p1.x, p2.x) + pad + lw;
			const minY = Math.min(p1.y, p2.y) - pad - lw;
			const maxY = Math.max(p1.y, p2.y) + pad + lw;
			return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
		}

		const rot = stamp.rotation || 0;
		const cos = Math.cos(-rot);
		const sin = Math.sin(-rot);
		const dx = p.x - stamp.x;
		const dy = p.y - stamp.y;
		const lx = dx * cos - dy * sin;
		const ly = dx * sin + dy * cos;
		const w = (stamp.width || stamp.size * 2) * U + lw;
		const h = (stamp.height || stamp.size * 1.5) * U + lw;
		return Math.abs(lx) <= w / 2 + pad && Math.abs(ly) <= h / 2 + pad;
	}

	const bx = calculateStampBox(stamp, U, ctx);
	const pad = 6 * U;
	return (
		p.x >= bx.x - pad && p.x <= bx.x + bx.w + pad && p.y >= bx.y - pad && p.y <= bx.y + bx.h + pad
	);
}

export function isPointInHandle(
	p: Point,
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): boolean {
	if (stamp.category === 'shapes') return false;
	const h = getHandleCoords(stamp, U, ctx);
	const dx = p.x - h.x;
	const dy = p.y - h.y;
	return dx * dx + dy * dy <= h.radius * h.radius;
}

export function isPointInDelete(
	p: Point,
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): boolean {
	const d = getDeleteCoords(stamp, U, ctx);
	const dx = p.x - d.x;
	const dy = p.y - d.y;
	return dx * dx + dy * dy <= d.radius * d.radius;
}

export function drawStamp(
	stamp: StampItem,
	isActive: boolean,
	ctx: CanvasDrawingContext,
	U: number,
	deleteBtnOn: boolean = true,
	resizeHandlesOn: boolean = true,
): void {
	const fontSize = stamp.size * 2 * U;
	ctx.save();
	ctx.font = getStampFont(stamp.size, U);
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.lineJoin = 'round';
	ctx.lineCap = 'round';

	if (stamp.isDrawing && stamp.paths) {
		const scale = stamp.size / (stamp.initialSize || 24);
		const sw = (stamp.strokeWidth || 4) * U * scale;
		ctx.save();
		ctx.translate(stamp.x, stamp.y);
		ctx.scale(scale, scale);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';

		if (stamp.strokeColor && stamp.strokeColor !== 'transparent') {
			ctx.strokeStyle = stamp.strokeColor;
			ctx.lineWidth = sw / scale + 4 * U;
			stamp.paths.forEach((path) => {
				if (path.points.length === 0) return;
				ctx.beginPath();
				if (path.points.length === 1) {
					ctx.arc(path.points[0].x, path.points[0].y, sw / scale / 2, 0, Math.PI * 2);
					ctx.fillStyle = stamp.strokeColor;
					ctx.fill();
				} else {
					ctx.moveTo(path.points[0].x, path.points[0].y);
					for (let i = 1; i < path.points.length; i++) {
						ctx.lineTo(path.points[i].x, path.points[i].y);
					}
					ctx.stroke();
				}
			});
		}

		ctx.strokeStyle = stamp.mainColor;
		ctx.lineWidth = sw / scale;
		stamp.paths.forEach((path) => {
			if (path.points.length === 0) return;
			ctx.beginPath();
			if (path.points.length === 1) {
				ctx.arc(path.points[0].x, path.points[0].y, sw / scale / 2, 0, Math.PI * 2);
				ctx.fillStyle = stamp.mainColor;
				ctx.fill();
			} else {
				ctx.moveTo(path.points[0].x, path.points[0].y);
				for (let i = 1; i < path.points.length; i++) {
					ctx.lineTo(path.points[i].x, path.points[i].y);
				}
				ctx.stroke();
			}
		});

		ctx.restore();
	} else if (stamp.category === 'shapes' || stamp.shapeType) {
		const lw = Math.max(1 * U, (stamp.strokeWidth || stamp.size || 2) * U);
		const hasFill = stamp.mainColor && stamp.mainColor !== 'transparent';
		const hasStroke = stamp.strokeColor && stamp.strokeColor !== 'transparent';

		if (stamp.shapeType === 'arrow') {
			ctx.save();
			const p1 = { x: stamp.x, y: stamp.y };
			const p2 = {
				x: stamp.endX ?? stamp.x + stamp.size * 3 * U,
				y: stamp.endY ?? stamp.y,
			};
			const dx = p2.x - p1.x;
			const dy = p2.y - p1.y;
			const len = Math.hypot(dx, dy);
			const angle = Math.atan2(dy, dx);
			const arrowColor =
				hasStroke && stamp.strokeColor !== 'transparent'
					? stamp.strokeColor
					: hasFill && stamp.mainColor !== 'transparent'
						? stamp.mainColor
						: '#ef4444';
			const baseHeadLen = Math.max(12 * U, lw * 4.5);
			const headLen = Math.min(len * 0.45, baseHeadLen);

			ctx.strokeStyle = arrowColor;
			ctx.fillStyle = arrowColor;
			ctx.lineWidth = lw;
			ctx.lineCap = 'round';
			ctx.lineJoin = 'miter';

			ctx.beginPath();
			ctx.moveTo(p1.x, p1.y);
			ctx.lineTo(p2.x - headLen * 0.6 * Math.cos(angle), p2.y - headLen * 0.6 * Math.sin(angle));
			ctx.stroke();

			const headAngle = Math.PI / 6;
			const a1 = angle - headAngle;
			const a2 = angle + headAngle;
			const w1 = { x: p2.x - headLen * Math.cos(a1), y: p2.y - headLen * Math.sin(a1) };
			const w2 = { x: p2.x - headLen * Math.cos(a2), y: p2.y - headLen * Math.sin(a2) };

			ctx.beginPath();
			ctx.moveTo(p2.x, p2.y);
			ctx.lineTo(w1.x, w1.y);
			ctx.lineTo(w2.x, w2.y);
			ctx.closePath();
			ctx.fill();
			ctx.restore();
		} else {
			ctx.save();
			ctx.translate(stamp.x, stamp.y);
			if (stamp.rotation) {
				ctx.rotate(stamp.rotation);
			}

			if (stamp.shapeType === 'rect') {
				const w = (stamp.width || stamp.size * 2) * U;
				const h = (stamp.height || stamp.size * 1.5) * U;
				const rx = -w / 2;
				const ry = -h / 2;
				const radius = Math.min(w, h, 20 * U) * 0.18;

				ctx.beginPath();
				if (typeof ctx.roundRect === 'function') {
					ctx.roundRect(rx, ry, w, h, radius);
				} else {
					ctx.rect(rx, ry, w, h);
				}

				if (hasFill) {
					ctx.fillStyle = stamp.mainColor;
					ctx.fill();
				}
				if (hasStroke) {
					ctx.strokeStyle = stamp.strokeColor;
					ctx.lineWidth = lw;
					ctx.stroke();
				} else if (!hasFill) {
					ctx.strokeStyle = '#ef4444';
					ctx.lineWidth = lw;
					ctx.stroke();
				}
			} else if (stamp.shapeType === 'circle') {
				const rx = (stamp.width ? stamp.width / 2 : stamp.size) * U;
				const ry = (stamp.height ? stamp.height / 2 : stamp.size) * U;
				ctx.beginPath();
				ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
				if (hasFill) {
					ctx.fillStyle = stamp.mainColor;
					ctx.fill();
				}
				if (hasStroke) {
					ctx.strokeStyle = stamp.strokeColor;
					ctx.lineWidth = lw;
					ctx.stroke();
				} else if (!hasFill) {
					ctx.strokeStyle = '#ef4444';
					ctx.lineWidth = lw;
					ctx.stroke();
				}
			}
			ctx.restore();
		}
	} else {
		const lines = getStampLines(stamp, U, ctx);
		const lineH = fontSize * 1.25;
		const startY = stamp.y - ((lines.length - 1) * lineH) / 2;

		if (stamp.strokeColor !== 'transparent') {
			if (stamp.badgeMode) {
				const bx = calculateStampBox(stamp, U, ctx);
				ctx.fillStyle = stamp.strokeColor;
				ctx.beginPath();
				const maxBadgeRadius = Math.min(bx.w, bx.h) * 0.25;
				const baseBadgeRadius =
					stamp.size < 8 ? Math.max(1.5 * U, (stamp.size / 8) * 6 * U) : 6 * U;
				const radius = Math.min(baseBadgeRadius, maxBadgeRadius);
				if (typeof ctx.roundRect === 'function') {
					ctx.roundRect(bx.x, bx.y, bx.w, bx.h, radius);
				} else {
					ctx.rect(bx.x, bx.y, bx.w, bx.h);
				}
				ctx.fill();
			} else {
				ctx.strokeStyle = stamp.strokeColor;
				ctx.lineWidth = Math.max(2, fontSize / 10);
				lines.forEach((line, i) => {
					ctx.strokeText(line, stamp.x, startY + i * lineH);
				});
			}
		}

		ctx.fillStyle = stamp.mainColor;
		lines.forEach((line, i) => {
			ctx.fillText(line, stamp.x, startY + i * lineH);
		});
	}

	if (isActive) {
		const themeColors = getCanvasThemeColors();
		const isShapes = stamp.category === 'shapes' || Boolean(stamp.shapeType);
		const isArrow = stamp.shapeType === 'arrow';

		if (isShapes && !isArrow) {
			const rot = stamp.rotation || 0;
			const w = (stamp.width || stamp.size * 2) * U;
			const h = (stamp.height || stamp.size * 1.5) * U;
			const cos = Math.cos(rot);
			const sin = Math.sin(rot);

			const toCanvas = (lx: number, ly: number) => ({
				x: stamp.x + lx * cos - ly * sin,
				y: stamp.y + lx * sin + ly * cos,
			});

			ctx.save();
			ctx.translate(stamp.x, stamp.y);
			ctx.rotate(rot);
			ctx.strokeStyle = themeColors.border;
			ctx.lineWidth = 1.5 * U;
			ctx.setLineDash([5 * U, 4 * U]);
			ctx.strokeRect(-w / 2, -h / 2, w, h);
			ctx.restore();

			const rotInfo = getShapeRotateHandleCoords(
				stamp,
				U,
				ctx.canvas?.width ?? 10000,
				ctx.canvas?.height ?? 10000,
			);

			ctx.save();
			ctx.setLineDash([]);
			ctx.strokeStyle = themeColors.border;
			ctx.lineWidth = 1.5 * U;
			ctx.beginPath();
			ctx.moveTo(rotInfo.stemFrom.x, rotInfo.stemFrom.y);
			ctx.lineTo(rotInfo.x, rotInfo.y);
			ctx.stroke();

			ctx.beginPath();
			ctx.arc(rotInfo.x, rotInfo.y, rotInfo.radius, 0, Math.PI * 2);
			ctx.fillStyle = themeColors.primary;
			ctx.fill();
			ctx.strokeStyle = '#ffffff';
			ctx.lineWidth = 1.5 * U;
			ctx.stroke();

			const rPaths = getRotatePaths();
			if (rPaths.length > 0) {
				ctx.save();
				ctx.translate(rotInfo.x, rotInfo.y);
				const s = (10 * U) / 24;
				ctx.scale(s, s);
				ctx.translate(-12, -12);
				ctx.strokeStyle = '#ffffff';
				ctx.lineWidth = 2.5;
				ctx.lineCap = 'round';
				ctx.lineJoin = 'round';
				rPaths.forEach((path) => ctx.stroke(path));
				ctx.restore();
			}
			ctx.restore();

			if (resizeHandlesOn) {
				const corners = [
					{ lx: -w / 2, ly: -h / 2 },
					{ lx: w / 2, ly: -h / 2 },
					{ lx: w / 2, ly: h / 2 },
					{ lx: -w / 2, ly: h / 2 },
				];
				corners.forEach(({ lx, ly }) => {
					const pt = toCanvas(lx, ly);
					ctx.beginPath();
					ctx.arc(pt.x, pt.y, 6.5 * U, 0, Math.PI * 2);
					ctx.fillStyle = '#ffffff';
					ctx.fill();
					ctx.strokeStyle = themeColors.border;
					ctx.lineWidth = 2 * U;
					ctx.stroke();
				});
			}

			if (deleteBtnOn) {
				const d = getDeleteCoords(stamp, U, ctx);
				drawTrashButton(ctx, d, U);
			}
		} else {
			const bx = calculateStampBox(stamp, U, ctx);
			ctx.save();
			ctx.strokeStyle = themeColors.border;
			ctx.lineWidth = 1.5 * U;
			ctx.setLineDash([5 * U, 4 * U]);
			ctx.strokeRect(bx.x, bx.y, bx.w, bx.h);
			ctx.restore();

			const h = getHandleCoords(stamp, U, ctx);

			ctx.beginPath();
			ctx.strokeStyle = themeColors.border;
			ctx.lineWidth = 1.5 * U;
			ctx.moveTo(stamp.x, h.isFlipped ? bx.y : bx.y + bx.h);
			ctx.lineTo(h.x, h.y);
			ctx.stroke();

			ctx.beginPath();
			ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
			ctx.fillStyle = themeColors.primary;
			ctx.fill();
			ctx.strokeStyle = '#ffffff';
			ctx.lineWidth = 1.5 * U;
			ctx.stroke();

			ctx.strokeStyle = '#ffffff';
			ctx.lineWidth = 1.6 * U;
			ctx.lineCap = 'round';
			const hx = h.x;
			const hy = h.y;
			const s = 6 * U;
			const a = 2.5 * U;
			ctx.beginPath();
			ctx.moveTo(hx - s, hy);
			ctx.lineTo(hx + s, hy);
			ctx.moveTo(hx - s + a, hy - a);
			ctx.lineTo(hx - s, hy);
			ctx.lineTo(hx - s + a, hy + a);
			ctx.moveTo(hx + s - a, hy - a);
			ctx.lineTo(hx + s, hy);
			ctx.lineTo(hx + s - a, hy + a);

			ctx.moveTo(hx, hy - s);
			ctx.lineTo(hx, hy + s);
			ctx.moveTo(hx - a, hy - s + a);
			ctx.lineTo(hx, hy - s);
			ctx.lineTo(hx + a, hy - s + a);
			ctx.moveTo(hx - a, hy + s - a);
			ctx.lineTo(hx, hy + s);
			ctx.lineTo(hx + a, hy + s - a);
			ctx.stroke();

			if (deleteBtnOn) {
				const d = getDeleteCoords(stamp, U, ctx);
				drawTrashButton(ctx, d, U);
			}

			if (resizeHandlesOn) {
				const resizes = getResizeHandleCoords(stamp, U, ctx);
				if (isArrow) {
					ctx.fillStyle = '#ffffff';
					ctx.strokeStyle = themeColors.border;
					ctx.lineWidth = 2 * U;

					ctx.beginPath();
					ctx.arc(resizes.left.x, resizes.left.y, 6.5 * U, 0, Math.PI * 2);
					ctx.fill();
					ctx.stroke();

					ctx.beginPath();
					ctx.arc(resizes.right.x, resizes.right.y, 6.5 * U, 0, Math.PI * 2);
					ctx.fill();
					ctx.stroke();
				} else {
					ctx.fillStyle = themeColors.primary;
					ctx.strokeStyle = '#ffffff';
					ctx.lineWidth = 1.5 * U;

					ctx.beginPath();
					ctx.arc(
						resizes.left.x,
						resizes.left.y,
						resizes.left.radius,
						Math.PI / 2,
						(3 * Math.PI) / 2,
					);
					ctx.closePath();
					ctx.fill();

					ctx.beginPath();
					ctx.arc(
						resizes.right.x,
						resizes.right.y,
						resizes.right.radius,
						-Math.PI / 2,
						Math.PI / 2,
					);
					ctx.closePath();
					ctx.fill();
				}
			}
		}
	}

	ctx.restore();
}

export function getStampItemHorizontalSnap(
	targetX: number,
	targetY: number,
	activeStamp: StampItem,
	allStamps: StampItem[],
	rulers: RulerItem[],
	U: number,
	ctx: StampMeasureContext,
): { snappedX: number; guide: SnapGuide | null } {
	if (rulers.length < 2) return { snappedX: targetX, guide: null };

	const nearThreshold = Math.max(16 * U, 14);
	const activeRuler = rulers.find((r) => Math.abs(targetY - r.y) <= nearThreshold);
	if (!activeRuler) return { snappedX: targetX, guide: null };

	const otherRulers = rulers.filter((r) => r.id !== activeRuler.id);
	const targetCandidates: { stamp: StampItem; ruler: RulerItem }[] = [];

	for (const st of allStamps) {
		if (st.id === activeStamp.id) continue;
		for (const r of otherRulers) {
			if (isStampAttachedToRuler(st, r, rulers, U)) {
				targetCandidates.push({ stamp: st, ruler: r });
				break;
			}
		}
	}

	if (targetCandidates.length === 0) return { snappedX: targetX, guide: null };

	const activeOffsets = getStampBoxOffsets(activeStamp, U, ctx);
	const snapThreshold = Math.max(8 * U, 7);

	let bestDist = Infinity;
	let bestSnappedX = targetX;
	let bestGuideX = targetX;
	let matchedRulers: RulerItem[] = [];

	for (const { stamp: target, ruler: targetRuler } of targetCandidates) {
		const targetOffsets = getStampBoxOffsets(target, U, ctx);
		const targetLeft = target.x - targetOffsets.left;
		const targetRight = target.x + targetOffsets.right;

		const dCenter = target.x - targetX;
		const absCenter = Math.abs(dCenter);
		if (absCenter <= snapThreshold && absCenter < bestDist) {
			bestDist = absCenter;
			bestSnappedX = target.x;
			bestGuideX = target.x;
			matchedRulers = [activeRuler, targetRuler];
		}

		const snappedFromLeft = targetLeft + activeOffsets.left;
		const dLeft = snappedFromLeft - targetX;
		const absLeft = Math.abs(dLeft);
		if (absLeft <= snapThreshold && absLeft + 1 < bestDist) {
			bestDist = absLeft + 1;
			bestSnappedX = snappedFromLeft;
			bestGuideX = targetLeft;
			matchedRulers = [activeRuler, targetRuler];
		}

		const snappedFromRight = targetRight - activeOffsets.right;
		const dRight = snappedFromRight - targetX;
		const absRight = Math.abs(dRight);
		if (absRight <= snapThreshold && absRight + 1 < bestDist) {
			bestDist = absRight + 1;
			bestSnappedX = snappedFromRight;
			bestGuideX = targetRight;
			matchedRulers = [activeRuler, targetRuler];
		}
	}

	if (matchedRulers.length === 0) {
		return { snappedX: targetX, guide: null };
	}

	const allYs = matchedRulers.map((r) => r.y);
	for (const cand of targetCandidates) {
		if (Math.abs(cand.stamp.x - bestSnappedX) <= 1.5) {
			allYs.push(cand.ruler.y);
		}
	}
	const minY = Math.min(...allYs);
	const maxY = Math.max(...allYs);
	const pad = 12 * U;

	return {
		snappedX: bestSnappedX,
		guide: {
			x: bestGuideX,
			y1: minY - pad,
			y2: maxY + pad,
		},
	};
}

export function drawSmartGuide(ctx: CanvasDrawingContext, guide: SnapGuide, U: number): void {
	const themeColors = getCanvasThemeColors();
	ctx.save();
	ctx.strokeStyle = themeColors.guide;
	ctx.lineWidth = 1.5 * U;
	ctx.setLineDash([4 * U, 3 * U]);
	ctx.beginPath();
	ctx.moveTo(guide.x, guide.y1);
	ctx.lineTo(guide.x, guide.y2);
	ctx.stroke();

	ctx.setLineDash([]);
	ctx.fillStyle = themeColors.guide;
	ctx.beginPath();
	ctx.arc(guide.x, guide.y1, 2.5 * U, 0, Math.PI * 2);
	ctx.arc(guide.x, guide.y2, 2.5 * U, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
}

export function drawRulers(
	rulers: RulerItem[],
	activeRulerId: string | null,
	isRulerMode: boolean,
	ctx: CanvasDrawingContext,
	U: number,
	canvasWidth: number,
	showDistance: boolean = false,
): void {
	if (rulers.length === 0) return;
	const themeColors = getCanvasThemeColors();

	for (const ruler of rulers) {
		const isActive = isRulerMode && ruler.id === activeRulerId;

		ctx.save();
		if (isActive) {
			ctx.strokeStyle = themeColors.border;
			ctx.lineWidth = 1.5 * U;
			ctx.setLineDash([6 * U, 4 * U]);
		} else {
			ctx.strokeStyle = themeColors.subtleRuler;
			ctx.lineWidth = 1 * U;
			ctx.setLineDash([5 * U, 5 * U]);
		}

		ctx.beginPath();
		ctx.moveTo(0, ruler.y);
		ctx.lineTo(canvasWidth, ruler.y);
		ctx.stroke();

		if (isActive) {
			const d = getRulerDeleteCoords(ruler, U);
			ctx.setLineDash([]);
			drawTrashButton(ctx, d, U);
		}

		ctx.restore();
	}

	if (showDistance && rulers.length >= 2) {
		const sorted = [...rulers].sort((a, b) => a.y - b.y);
		const dimX = Math.max(36 * U, 36);

		for (let i = 0; i < sorted.length - 1; i++) {
			const r1 = sorted[i];
			const r2 = sorted[i + 1];
			const distPx = Math.round(r2.y - r1.y);
			if (distPx <= 2) continue;
			const midY = (r1.y + r2.y) / 2;

			ctx.save();
			ctx.strokeStyle = themeColors.subtleRuler;
			ctx.lineWidth = 1 * U;
			ctx.setLineDash([3 * U, 3 * U]);
			ctx.beginPath();
			ctx.moveTo(dimX, r1.y);
			ctx.lineTo(dimX, r2.y);
			ctx.stroke();

			const text = `${distPx} px`;
			const fontSize = Math.max(9, Math.round(10 * U));
			ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
			const tw = ctx.measureText(text).width;
			const bw = tw + 8 * U;
			const bh = Math.max(14 * U, fontSize + 4 * U);
			const bx = dimX - bw / 2;
			const by = midY - bh / 2;

			ctx.fillStyle = themeColors.badge;
			ctx.setLineDash([]);
			ctx.beginPath();
			if (typeof ctx.roundRect === 'function') {
				ctx.roundRect(bx, by, bw, bh, 4 * U);
			} else {
				ctx.rect(bx, by, bw, bh);
			}
			ctx.fill();
			ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
			ctx.lineWidth = 1 * U;
			ctx.stroke();

			ctx.fillStyle = '#ffffff';
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillText(text, dimX, midY);
			ctx.restore();
		}
	}
}

export function getStampBoundingPoints(
	stamp: StampItem,
	U: number,
	ctx: StampMeasureContext,
): Point[] {
	if (stamp.category === 'shapes' || stamp.shapeType) {
		const lw = Math.max(1 * U, (stamp.strokeWidth || stamp.size || 2) * U);

		if (stamp.shapeType === 'arrow') {
			const p1 = { x: stamp.x, y: stamp.y };
			const p2 = {
				x: stamp.endX ?? stamp.x + stamp.size * 3 * U,
				y: stamp.endY ?? stamp.y,
			};
			const dx = p2.x - p1.x;
			const dy = p2.y - p1.y;
			const len = Math.hypot(dx, dy);
			const angle = Math.atan2(dy, dx);
			const baseHeadLen = Math.max(12 * U, lw * 4.5);
			const headLen = Math.min(len * 0.45, baseHeadLen);
			const headAngle = Math.PI / 6;

			const w1 = {
				x: p2.x - headLen * Math.cos(angle - headAngle),
				y: p2.y - headLen * Math.sin(angle - headAngle),
			};
			const w2 = {
				x: p2.x - headLen * Math.cos(angle + headAngle),
				y: p2.y - headLen * Math.sin(angle + headAngle),
			};
			const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
			return [p1, p2, w1, w2, mid];
		}

		const rot = stamp.rotation || 0;
		const w = (stamp.width || stamp.size * 2) * U + lw;
		const h = (stamp.height || stamp.size * 1.5) * U + lw;
		const cos = Math.cos(rot);
		const sin = Math.sin(rot);

		const toCanvas = (lx: number, ly: number) => ({
			x: stamp.x + lx * cos - ly * sin,
			y: stamp.y + lx * sin + ly * cos,
		});

		return [
			toCanvas(-w / 2, -h / 2),
			toCanvas(w / 2, -h / 2),
			toCanvas(w / 2, h / 2),
			toCanvas(-w / 2, h / 2),
			{ x: stamp.x, y: stamp.y },
		];
	}

	const box = calculateStampBox(stamp, U, ctx);
	return [
		{ x: box.x, y: box.y },
		{ x: box.x + box.w, y: box.y },
		{ x: box.x + box.w, y: box.y + box.h },
		{ x: box.x, y: box.y + box.h },
		{ x: stamp.x, y: stamp.y },
	];
}

export function isStampInSelection(
	stamp: StampItem,
	shape: SelectionShape,
	mode: SelectionMode,
	points: Point[],
	U: number,
	ctx: StampMeasureContext,
): boolean {
	if (points.length < 2) return false;

	const stampPts = getStampBoundingPoints(stamp, U, ctx);
	if (stampPts.length === 0) return false;

	const selBox = computePointsAABB(points);
	const stampBox = computePointsAABB(stampPts);
	if (!selBox || !stampBox) return false;

	//! Швидкий O(1) AABB-відсів перед складним геометричним тестом полігону/відрізків
	if (mode === 'inside' && !isAABBInside(stampBox, selBox)) {
		return false;
	}
	if (mode === 'intersect' && !doAABBsOverlap(stampBox, selBox)) {
		return false;
	}

	if (shape === 'rect') {
		const p0 = points[0];
		const p1 = points[points.length - 1];
		const minX = Math.min(p0.x, p1.x);
		const maxX = Math.max(p0.x, p1.x);
		const minY = Math.min(p0.y, p1.y);
		const maxY = Math.max(p0.y, p1.y);

		const rectPoly: Point[] = [
			{ x: minX, y: minY },
			{ x: maxX, y: minY },
			{ x: maxX, y: maxY },
			{ x: minX, y: maxY },
		];

		if (mode === 'inside') {
			return stampPts.every((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY);
		} else {
			if (stampPts.some((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY)) {
				return true;
			}
			if (rectPoly.some((rp) => isPointInPolygon(rp, stampPts.slice(0, 4)))) {
				return true;
			}
			const sEdges: [Point, Point][] = [
				[stampPts[0], stampPts[1]],
				[stampPts[1], stampPts[2]],
				[stampPts[2], stampPts[3]],
				[stampPts[3], stampPts[0]],
			];
			const rEdges: [Point, Point][] = [
				[rectPoly[0], rectPoly[1]],
				[rectPoly[1], rectPoly[2]],
				[rectPoly[2], rectPoly[3]],
				[rectPoly[3], rectPoly[0]],
			];
			for (const se of sEdges) {
				for (const re of rEdges) {
					if (doSegmentsIntersect(se[0], se[1], re[0], re[1])) {
						return true;
					}
				}
			}
			return false;
		}
	} else {
		if (points.length < 3) return false;

		if (mode === 'inside') {
			return stampPts.every((p) => isPointInPolygon(p, points));
		} else {
			if (stampPts.some((p) => isPointInPolygon(p, points))) {
				return true;
			}
			if (points.some((lp) => isPointInPolygon(lp, stampPts.slice(0, 4)))) {
				return true;
			}
			const sEdges: [Point, Point][] = [
				[stampPts[0], stampPts[1]],
				[stampPts[1], stampPts[2]],
				[stampPts[2], stampPts[3]],
				[stampPts[3], stampPts[0]],
			];
			for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
				const pA = points[j];
				const pB = points[i];
				for (const se of sEdges) {
					if (doSegmentsIntersect(pA, pB, se[0], se[1])) {
						return true;
					}
				}
			}
			return false;
		}
	}
}

export function drawAreaSelectionOverlay(
	ctx: CanvasDrawingContext,
	shape: SelectionShape,
	points: Point[],
	U: number,
): void {
	if (points.length < 2) return;

	const themeColors = getCanvasThemeColors();
	ctx.save();
	ctx.fillStyle = themeColors.subtle;
	ctx.strokeStyle = themeColors.border;
	ctx.lineWidth = 1.5 * U;
	ctx.setLineDash([5 * U, 4 * U]);

	if (shape === 'rect') {
		const p0 = points[0];
		const p1 = points[points.length - 1];
		const minX = Math.min(p0.x, p1.x);
		const maxX = Math.max(p0.x, p1.x);
		const minY = Math.min(p0.y, p1.y);
		const maxY = Math.max(p0.y, p1.y);
		const w = maxX - minX;
		const h = maxY - minY;

		ctx.fillRect(minX, minY, w, h);
		ctx.strokeRect(minX, minY, w, h);

		ctx.setLineDash([]);
		ctx.fillStyle = '#ffffff';
		ctx.lineWidth = 1.5 * U;
		const corners = [
			{ x: minX, y: minY },
			{ x: maxX, y: minY },
			{ x: maxX, y: maxY },
			{ x: minX, y: maxY },
		];
		corners.forEach((c) => {
			ctx.beginPath();
			ctx.arc(c.x, c.y, 3.5 * U, 0, Math.PI * 2);
			ctx.fill();
			ctx.stroke();
		});
	} else {
		ctx.beginPath();
		ctx.moveTo(points[0].x, points[0].y);
		for (let i = 1; i < points.length; i++) {
			ctx.lineTo(points[i].x, points[i].y);
		}
		ctx.closePath();
		ctx.fill();
		ctx.stroke();

		ctx.setLineDash([]);
		ctx.fillStyle = '#ffffff';
		ctx.beginPath();
		ctx.arc(points[0].x, points[0].y, 4 * U, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
	}

	ctx.restore();
}

export function getMultiSelectionBounds(
	stamps: StampItem[],
	U: number,
	ctx: StampMeasureContext,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
	if (stamps.length < 2) return null;

	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;

	stamps.forEach((s) => {
		const pts = getStampBoundingPoints(s, U, ctx);
		pts.forEach((p) => {
			if (p.x < minX) minX = p.x;
			if (p.x > maxX) maxX = p.x;
			if (p.y < minY) minY = p.y;
			if (p.y > maxY) maxY = p.y;
		});
	});

	if (minX === Infinity) return null;

	const pad = 6 * U;
	return {
		minX: minX - pad,
		minY: minY - pad,
		maxX: maxX + pad,
		maxY: maxY + pad,
	};
}

export function drawMultiSelectionBox(
	ctx: CanvasDrawingContext,
	stamps: StampItem[],
	U: number,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
	if (stamps.length < 2) return null;

	const bounds = getMultiSelectionBounds(stamps, U, ctx);
	if (!bounds) return null;

	const themeColors = getCanvasThemeColors();
	stamps.forEach((s) => {
		const pts = getStampBoundingPoints(s, U, ctx);
		ctx.save();
		ctx.strokeStyle = themeColors.subtleRuler;
		ctx.lineWidth = 1 * U;
		ctx.setLineDash([3 * U, 3 * U]);
		if (pts.length >= 4) {
			ctx.beginPath();
			ctx.moveTo(pts[0].x, pts[0].y);
			for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
			ctx.closePath();
			ctx.stroke();
		}
		ctx.restore();
	});

	const bx = bounds.minX;
	const by = bounds.minY;
	const bw = bounds.maxX - bounds.minX;
	const bh = bounds.maxY - bounds.minY;

	ctx.save();
	ctx.strokeStyle = themeColors.border;
	ctx.lineWidth = 1.5 * U;
	ctx.setLineDash([6 * U, 4 * U]);
	ctx.strokeRect(bx, by, bw, bh);

	ctx.setLineDash([]);
	ctx.fillStyle = '#ffffff';
	const corners = [
		{ x: bx, y: by },
		{ x: bx + bw, y: by },
		{ x: bx + bw, y: by + bh },
		{ x: bx, y: by + bh },
	];
	corners.forEach((c) => {
		ctx.beginPath();
		ctx.arc(c.x, c.y, 4 * U, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
	});

	ctx.restore();

	return bounds;
}
