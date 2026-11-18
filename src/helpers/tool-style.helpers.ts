import { ShapeType, StampCategory, ToolMode } from '@/types/editor.types';

export interface ColorPair {
	main: string;
	stroke: string;
}

/** What decides the size and colors the current tool draws with */
export interface ToolStyleState {
	currentMode: ToolMode;
	stampCategory: StampCategory;
	selectedShape: ShapeType;
	toolSizes: Record<ToolMode, number>;
	toolColors: Record<'pencil' | 'stamp', ColorPair>;
	categoryColors: Record<StampCategory, ColorPair>;
	shapeSizes: Record<ShapeType, number>;
	shapeColors: Record<ShapeType, ColorPair>;
}

export const DEFAULT_SHAPE_SIZE = 2;
export const DEFAULT_TOOL_SIZE = 24;
export const DEFAULT_ACCENT_COLOR = '#ef4444';

function isStampTool(mode: ToolMode): boolean {
	return mode === 'stamp' || mode === 'select';
}

function isShapeStamp(state: ToolStyleState): boolean {
	return isStampTool(state.currentMode) && state.stampCategory === 'shapes';
}

function isVisible(color: string | undefined): color is string {
	return color !== undefined && color !== '' && color !== 'transparent';
}

// An arrow is drawn in a single color: its outline color, else its fill, else the accent
function resolveArrowColor(colors: ColorPair): string {
	if (isVisible(colors.stroke)) return colors.stroke;
	if (isVisible(colors.main)) return colors.main;
	return DEFAULT_ACCENT_COLOR;
}

export function resolveToolSize(state: ToolStyleState): number {
	if (isShapeStamp(state)) return state.shapeSizes[state.selectedShape] ?? DEFAULT_SHAPE_SIZE;
	// The selection tool resizes stamps, so it shows the stamp size
	if (state.currentMode === 'select') return state.toolSizes.stamp ?? DEFAULT_TOOL_SIZE;
	return state.toolSizes[state.currentMode] ?? DEFAULT_TOOL_SIZE;
}

export function resolveMainColor(state: ToolStyleState): string {
	if (!isStampTool(state.currentMode)) return state.toolColors.pencil.main;
	if (state.stampCategory === 'shapes') {
		if (state.selectedShape === 'arrow') return resolveArrowColor(state.shapeColors.arrow);
		return state.shapeColors[state.selectedShape]?.main ?? 'transparent';
	}
	return state.categoryColors[state.stampCategory]?.main ?? DEFAULT_ACCENT_COLOR;
}

export function resolveStrokeColor(state: ToolStyleState): string {
	if (!isStampTool(state.currentMode)) return state.toolColors.pencil.stroke;
	if (state.stampCategory === 'shapes') {
		if (state.selectedShape === 'arrow') return resolveArrowColor(state.shapeColors.arrow);
		return state.shapeColors[state.selectedShape]?.stroke ?? DEFAULT_ACCENT_COLOR;
	}
	return state.categoryColors[state.stampCategory]?.stroke ?? 'transparent';
}

export type ColorKind = 'main' | 'stroke';

/** Colors to push to the stamp being edited */
export interface StampColors {
	main: string;
	stroke: string;
}

export interface ColorChange {
	toolColors: Record<'pencil' | 'stamp', ColorPair>;
	categoryColors: Record<StampCategory, ColorPair>;
	shapeColors: Record<ShapeType, ColorPair>;
	/** Colors for the active stamp; null when the pencil color was changed */
	stamp: StampColors | null;
	/** True when the outline was just turned off (transparent) on a stamp that has a separate outline */
	outlineDisabled: boolean;
	/** True for an arrow, which has one color for both its fill and its outline */
	isArrow: boolean;
}

/**
 * Applies a new fill or outline color to whatever the current tool colors:
 * the pencil, the selected shape or the current stamp category. An arrow has a single color, so
 * either kind sets both. Colors of everything else stay as they are (same object references).
 */
export function applyColorChange(
	state: ToolStyleState,
	kind: ColorKind,
	color: string,
): ColorChange {
	const unchanged = {
		toolColors: state.toolColors,
		categoryColors: state.categoryColors,
		shapeColors: state.shapeColors,
	};

	if (!isStampTool(state.currentMode)) {
		return {
			...unchanged,
			toolColors: {
				...state.toolColors,
				pencil: { ...state.toolColors.pencil, [kind]: color },
			},
			stamp: null,
			outlineDisabled: false,
			isArrow: false,
		};
	}

	const isArrow = state.stampCategory === 'shapes' && state.selectedShape === 'arrow';
	if (isArrow) {
		return {
			...unchanged,
			shapeColors: { ...state.shapeColors, arrow: { main: color, stroke: color } },
			stamp: { main: color, stroke: color },
			outlineDisabled: false,
			isArrow: true,
		};
	}

	// The color that is not being changed is kept on the stamp as it currently is
	const stamp: StampColors = {
		main: kind === 'main' ? color : resolveMainColor(state),
		stroke: kind === 'stroke' ? color : resolveStrokeColor(state),
	};
	const outlineDisabled = kind === 'stroke' && color === 'transparent';

	if (state.stampCategory === 'shapes') {
		return {
			...unchanged,
			shapeColors: {
				...state.shapeColors,
				[state.selectedShape]: { ...state.shapeColors[state.selectedShape], [kind]: color },
			},
			stamp,
			outlineDisabled,
			isArrow: false,
		};
	}

	return {
		...unchanged,
		categoryColors: {
			...state.categoryColors,
			[state.stampCategory]: { ...state.categoryColors[state.stampCategory], [kind]: color },
		},
		stamp,
		outlineDisabled,
		isArrow: false,
	};
}

export interface SizeChange {
	toolSizes: Record<ToolMode, number>;
	shapeSizes: Record<ShapeType, number>;
	/** True when the size belongs to a stamp that is not a shape, so it can be remembered per text */
	isRememberable: boolean;
}

/**
 * Applies a new size to the current tool. The selection tool resizes stamps, so it moves the stamp
 * size too; a shape keeps its own size.
 */
export function applySizeChange(state: ToolStyleState, size: number): SizeChange {
	const shapeSizes = isShapeStamp(state)
		? { ...state.shapeSizes, [state.selectedShape]: size }
		: state.shapeSizes;

	return {
		toolSizes: {
			...state.toolSizes,
			[state.currentMode]: size,
			...(state.currentMode === 'select' ? { stamp: size } : {}),
		},
		shapeSizes,
		isRememberable: isStampTool(state.currentMode) && state.stampCategory !== 'shapes',
	};
}
