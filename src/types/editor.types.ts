import { AccentSkin, DarkSurfaceTone, LightSurfaceTone } from './appearance.types';

export * from './appearance.types';

export type ToolMode = 'select' | 'pencil' | 'stamp' | 'eraser' | 'ruler';
export type StampCategory =
	| 'notes'
	| 'chords'
	| 'count'
	| 'clefs'
	| 'rests'
	| 'meter'
	| 'barmarks'
	| 'custom'
	| 'text'
	| 'draw'
	| 'shapes';
export type SelectFilterCategory = 'all' | StampCategory;
export type ShapeType = 'rect' | 'circle' | 'arrow';
export type SelectionShape = 'lasso' | 'rect';
export type SelectionMode = 'inside' | 'intersect';
/** What the eraser wipes: everything, the section of the first item it touched, or the same signs */
export type EraserMode = 'all' | 'category' | 'same';
export type NoteNamingSystem =
	'solfege-uk' | 'solfege-it' | 'english' | 'german' | 'degrees' | 'degrees-roman';

export const TOOL_MODES: readonly ToolMode[] = ['select', 'pencil', 'stamp', 'ruler', 'eraser'];
export const NOTE_NAMING_SYSTEM_IDS: readonly NoteNamingSystem[] = [
	'solfege-uk',
	'solfege-it',
	'english',
	'german',
	'degrees',
	'degrees-roman',
];
export const STAMP_CATEGORY_IDS: readonly StampCategory[] = [
	'notes',
	'chords',
	'count',
	'clefs',
	'rests',
	'meter',
	'barmarks',
	'custom',
	'text',
	'draw',
	'shapes',
];

// Type guards for safe boundary narrowing without type assertions (`as`)
export function isToolMode(val: unknown): val is ToolMode {
	return (
		val === 'select' || val === 'pencil' || val === 'stamp' || val === 'eraser' || val === 'ruler'
	);
}

export function isStampCategory(val: unknown): val is StampCategory {
	return (
		val === 'notes' ||
		val === 'chords' ||
		val === 'count' ||
		val === 'clefs' ||
		val === 'rests' ||
		val === 'meter' ||
		val === 'barmarks' ||
		val === 'custom' ||
		val === 'text' ||
		val === 'draw' ||
		val === 'shapes'
	);
}

export function isNoteNamingSystem(val: unknown): val is NoteNamingSystem {
	return (
		val === 'solfege-uk' ||
		val === 'solfege-it' ||
		val === 'english' ||
		val === 'german' ||
		val === 'degrees' ||
		val === 'degrees-roman'
	);
}

export function isSelectFilterCategory(val: unknown): val is SelectFilterCategory {
	return val === 'all' || isStampCategory(val);
}

export function isAccentSkin(val: unknown): val is AccentSkin {
	return (
		val === 'orange' || val === 'cobalt' || val === 'purple' || val === 'lime' || val === 'amber'
	);
}

export function isDarkSurfaceTone(val: unknown): val is DarkSurfaceTone {
	return val === 'oled' || val === 'obsidian' || val === 'carbon' || val === 'tinted';
}

export function isLightSurfaceTone(val: unknown): val is LightSurfaceTone {
	return val === 'pure' || val === 'anodized' || val === 'cotton' || val === 'tinted';
}

export interface RulerItem {
	id: string;
	y: number;
}

export interface StampDrawingPath {
	points: Point[];
}

export interface AutoCountItem {
	id: string;
	text: string;
	enabled: boolean;
}

/** What an auto-annotated (OMR) stamp looked like when it was placed */
export interface AutoStampOrigin {
	x: number;
	y: number;
	size: number;
	text: string;
	mainColor: string;
	strokeColor: string;
	rotation: number;
}

export interface StampItem {
	id: string;
	x: number;
	y: number;
	size: number;
	text: string;
	mainColor: string;
	strokeColor: string;
	badgeMode?: boolean;
	category?: StampCategory;
	isDrawing?: boolean;
	initialSize?: number;
	rawBounds?: { width: number; height: number };
	paths?: StampDrawingPath[];
	strokeWidth?: number;
	isAutoCount?: boolean;
	autoCountIndex?: number;
	autoCountSeqId?: string;
	shapeType?: ShapeType;
	width?: number;
	height?: number;
	endX?: number;
	endY?: number;
	rotation?: number;
	/** Set only on auto-annotated stamps: marks their origin and lets edits be detected */
	autoOrigin?: AutoStampOrigin;
}

export interface TextStampItem extends StampItem {
	isDrawing?: false;
	shapeType?: undefined;
}

export interface DrawingStampItem extends StampItem {
	isDrawing: true;
	paths: StampDrawingPath[];
}

export interface ShapeStampItem extends StampItem {
	category?: 'shapes';
	shapeType: ShapeType;
}

export interface RectShapeStampItem extends ShapeStampItem {
	shapeType: 'rect';
}

export interface CircleShapeStampItem extends ShapeStampItem {
	shapeType: 'circle';
}

export interface ArrowShapeStampItem extends ShapeStampItem {
	shapeType: 'arrow';
	endX: number;
	endY: number;
}

//! Типобезпечні предикати звуження штампів (Task 088 / A-6)
export function isShapeStamp(stamp: StampItem): stamp is ShapeStampItem {
	return stamp.category === 'shapes' || Boolean(stamp.shapeType);
}

export function isDrawingStamp(stamp: StampItem): stamp is DrawingStampItem {
	return Boolean(stamp.isDrawing);
}

export function isTextStamp(stamp: StampItem): stamp is TextStampItem {
	return !isShapeStamp(stamp) && !isDrawingStamp(stamp);
}

export type StrokeKind = 'pencil' | 'eraser';

/**
 * A finished freehand stroke stored as data, so it can be replayed onto a canvas at any time.
 * Strokes are immutable once created, which lets history entries share them without copying.
 */
export interface StrokeItem {
	id: string;
	kind: StrokeKind;
	// Stroke color, ignored for the eraser
	color: string;
	// Line width in canvas pixels
	width: number;
	// Flat list of x, y pairs. See `getStrokeShape` for how the points are interpreted
	points: number[];
	// Chronological order across all strokes of the sheet, used to replay erasers correctly
	seq: number;
}

/** A stroke that is being drawn right now; becomes a StrokeItem on pointer up */
export interface StrokeDraft {
	id: string;
	kind: StrokeKind;
	color: string;
	width: number;
	seq: number;
	points: number[];
}

/** Sheet content in z-order: a run of pencil strokes (one raster cache layer) or a single stamp */
export type CanvasLayerItem =
	| {
			type: 'stroke';
			id: string;
			// Never mutated in place: a new array is created on every change so history can share it
			strokes: readonly StrokeItem[];
	  }
	| {
			type: 'stamp';
			id: string;
			stamp: StampItem;
	  };

export interface HistoryItem {
	rulers: RulerItem[];
	// Erasers act on all stroke layers, so they are stored once for the whole sheet
	erasers: readonly StrokeItem[];
	layers: CanvasLayerItem[];
}

export interface Point {
	x: number;
	y: number;
}

export interface BoundingBox {
	x: number;
	y: number;
	w: number;
	h: number;
}

/**
 * Minimal canvas context needed for measuring and hit-testing stamps.
 * `CanvasRenderingContext2D` satisfies it, which also lets unit tests pass a light mock
 * without type assertions.
 */
export interface StampMeasureContext {
	font: string;
	textAlign: CanvasTextAlign;
	textBaseline: CanvasTextBaseline;
	canvas?: { width: number; height: number } | null;
	save(): void;
	restore(): void;
	measureText(text: string): {
		width: number;
		actualBoundingBoxLeft?: number;
		actualBoundingBoxRight?: number;
		actualBoundingBoxAscent?: number;
		actualBoundingBoxDescent?: number;
	};
}

export interface SnapGuide {
	x: number;
	y1: number;
	y2: number;
}
