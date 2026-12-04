import {
	DEFAULT_SHAPE_ARROW_LENGTH,
	DEFAULT_SHAPE_CIRCLE_SIZE,
	DEFAULT_SHAPE_RECT_HEIGHT,
	DEFAULT_SHAPE_RECT_WIDTH,
} from '@/constants/editor.constants';
import {
	Point,
	RulerItem,
	ShapeType,
	StampItem,
	StampMeasureContext,
	isShapeStamp,
} from '@/types/editor.types';
import {
	buildShapePreset,
	clampArrowHead,
	ShapePreset,
	snapToSquare,
} from '@/helpers/geometry.helpers';
import { getClosestRulerY } from '@/helpers/ruler.helpers';
import { createId } from '@/helpers/id.helpers';
import { clampStampPosition } from '@/services/canvas-renderer.service';
import { LayerState } from '@/helpers/stroke-layers.helpers';
import { PencilCanvasElement } from './pencil-tool.service';

export interface ShapeToolContext<TCanvas extends PencilCanvasElement = HTMLCanvasElement> {
	layers: LayerState<TCanvas>[];
	rulers: RulerItem[];
	rulersSnap: boolean;
	selectedShape: ShapeType;
	currentSize: number;
	mainColor: string;
	strokeColor: string;
	U: number;
	canvasWidth: number;
	canvasHeight: number;
	measureCtx: StampMeasureContext | null;
	lastShapePresets: Record<ShapeType, ShapePreset | null>;
	activeStamp: StampItem | null;
	activeOrig: string;
	isCreatingShape: boolean;
	shapeStartPt: Point | null;
	dragMoved: boolean;
	saveHistory: () => void;
	scheduleRender: () => void;
	render: () => void;
	onSelectStamp?: (stamp: StampItem) => void;
}

export function onShapeDown<TCanvas extends PencilCanvasElement>(
	pt: Point,
	ctx: ShapeToolContext<TCanvas>,
): void {
	if (ctx.activeStamp && isShapeStamp(ctx.activeStamp)) {
		const shapeT = ctx.activeStamp.shapeType || 'rect';
		ctx.lastShapePresets[shapeT] = buildShapePreset(ctx.activeStamp, ctx.currentSize);
	}

	ctx.isCreatingShape = true;
	const canvasW = ctx.canvasWidth;
	const canvasH = ctx.canvasHeight;
	const U = ctx.U;
	const shape = ctx.selectedShape || 'rect';
	const preset = ctx.lastShapePresets[shape];
	const initialLw = Math.max(1 * U, (preset?.strokeWidth ?? ctx.currentSize) * U);
	const halfLw = initialLw / 2;

	const snapY = ctx.rulersSnap ? getClosestRulerY(pt.y, ctx.rulers, 16 * U) : null;
	const rawStartY = snapY !== null ? snapY : pt.y;
	const clampedStartX = Math.max(halfLw, Math.min(canvasW - halfLw, pt.x));
	const clampedStartY = Math.max(halfLw, Math.min(canvasH - halfLw, rawStartY));
	ctx.shapeStartPt = { x: clampedStartX, y: clampedStartY };

	const newShapeStamp: StampItem = {
		id: createId('shape'),
		x: clampedStartX,
		y: clampedStartY,
		size: preset?.strokeWidth ?? ctx.currentSize,
		category: 'shapes',
		shapeType: shape,
		text: shape,
		mainColor: preset?.mainColor ?? ctx.mainColor,
		strokeColor: preset?.strokeColor ?? ctx.strokeColor,
		strokeWidth: preset?.strokeWidth ?? ctx.currentSize,
		rotation: 0,
		width: shape === 'arrow' ? undefined : 0,
		height: shape === 'arrow' ? undefined : 0,
		endX: shape === 'arrow' ? clampedStartX : undefined,
		endY: shape === 'arrow' ? clampedStartY : undefined,
	};

	ctx.layers.push({
		type: 'stamp',
		id: newShapeStamp.id,
		stamp: newShapeStamp,
	});
	ctx.activeStamp = newShapeStamp;
	ctx.activeOrig = JSON.stringify(newShapeStamp);
	ctx.scheduleRender();
}

export function onShapeMove<TCanvas extends PencilCanvasElement>(
	pt: Point,
	ctx: ShapeToolContext<TCanvas>,
): void {
	if (!ctx.isCreatingShape || !ctx.activeStamp || !ctx.shapeStartPt) return;
	const active = ctx.activeStamp;
	const p1 = ctx.shapeStartPt;
	const shape = active.shapeType || 'rect';
	ctx.dragMoved = true;

	const canvasW = ctx.canvasWidth;
	const canvasH = ctx.canvasHeight;
	const U = ctx.U;
	const lw = Math.max(1 * U, (active.strokeWidth || active.size || ctx.currentSize) * U);
	const halfLw = lw / 2;

	if (shape === 'arrow') {
		const clampedHead = clampArrowHead(p1, pt, lw, canvasW, canvasH);
		active.endX = clampedHead.x;
		active.endY = clampedHead.y;
	} else if (shape === 'rect' || shape === 'circle') {
		const clampedPtX = Math.max(halfLw, Math.min(canvasW - halfLw, pt.x));
		const clampedPtY = Math.max(halfLw, Math.min(canvasH - halfLw, pt.y));
		const dx = clampedPtX - p1.x;
		const dy = clampedPtY - p1.y;
		//! Майже квадрат / майже коло прилипає до точного; кут, з якого почали, на місці
		const size = snapToSquare(Math.max(4, Math.abs(dx) / U), Math.max(4, Math.abs(dy) / U));
		active.width = size.width;
		active.height = size.height;
		active.x = p1.x + ((dx < 0 ? -1 : 1) * size.width * U) / 2;
		active.y = p1.y + ((dy < 0 ? -1 : 1) * size.height * U) / 2;
	}
	ctx.scheduleRender();
}

export function onShapeUp<TCanvas extends PencilCanvasElement>(
	ctx: ShapeToolContext<TCanvas>,
): void {
	if (!ctx.isCreatingShape) return;
	ctx.isCreatingShape = false;
	const active = ctx.activeStamp;
	if (active && ctx.shapeStartPt) {
		const p1 = ctx.shapeStartPt;
		const U = ctx.U;
		const shape = active.shapeType || 'rect';

		const isArrow = shape === 'arrow';
		const arrowDist = isArrow
			? Math.hypot((active.endX ?? p1.x) - p1.x, (active.endY ?? p1.y) - p1.y)
			: 0;
		const shapeW = (active.width || 0) * U;
		const shapeH = (active.height || 0) * U;
		const isTiny = isArrow ? arrowDist < 8 * U : Math.max(shapeW, shapeH) < 8 * U;

		// If user clicked without dragging, apply preset dimensions or defaults
		if (isTiny) {
			const preset = ctx.lastShapePresets[shape];
			if (shape === 'arrow') {
				const dx = preset?.dx ?? DEFAULT_SHAPE_ARROW_LENGTH * U;
				const dy = preset?.dy ?? 0;
				active.x = p1.x;
				active.y = p1.y;
				active.endX = p1.x + dx;
				active.endY = p1.y + dy;
			} else if (shape === 'rect') {
				active.x = p1.x;
				active.y = p1.y;
				active.width = preset?.width ?? DEFAULT_SHAPE_RECT_WIDTH;
				active.height = preset?.height ?? DEFAULT_SHAPE_RECT_HEIGHT;
				active.rotation = preset?.rotation ?? 0;
			} else if (shape === 'circle') {
				active.x = p1.x;
				active.y = p1.y;
				active.width = preset?.width ?? DEFAULT_SHAPE_CIRCLE_SIZE;
				active.height = preset?.height ?? DEFAULT_SHAPE_CIRCLE_SIZE;
				active.rotation = preset?.rotation ?? 0;
			}
			if (preset) {
				active.strokeWidth = preset.strokeWidth;
				active.size = preset.strokeWidth;
				active.mainColor = preset.mainColor;
				active.strokeColor = preset.strokeColor;
			} else {
				active.size = ctx.currentSize;
				active.strokeWidth = ctx.currentSize;
			}
		} else {
			active.size = ctx.currentSize;
			active.strokeWidth = ctx.currentSize;
		}

		ctx.lastShapePresets[shape] = buildShapePreset(active, ctx.currentSize);

		if (ctx.measureCtx) {
			const clamped = clampStampPosition(active.x, active.y, active, U, ctx.measureCtx);
			const shiftX = clamped.x - active.x;
			const shiftY = clamped.y - active.y;
			active.x = clamped.x;
			active.y = clamped.y;
			if (
				active.shapeType === 'arrow' &&
				active.endX !== undefined &&
				active.endY !== undefined
			) {
				active.endX += shiftX;
				active.endY += shiftY;
			}
		}

		ctx.activeOrig = JSON.stringify(active);
		ctx.saveHistory();
		ctx.render();
		ctx.onSelectStamp?.(active);
	}
	ctx.shapeStartPt = null;
}

export function onShapeCancel<TCanvas extends PencilCanvasElement>(
	ctx: ShapeToolContext<TCanvas>,
): void {
	if (!ctx.isCreatingShape) return;
	ctx.isCreatingShape = false;
	ctx.shapeStartPt = null;
	if (ctx.activeStamp) {
		const activeId = ctx.activeStamp.id;
		ctx.layers = ctx.layers.filter((l) => !(l.type === 'stamp' && l.id === activeId));
		ctx.activeStamp = null;
	}
}
