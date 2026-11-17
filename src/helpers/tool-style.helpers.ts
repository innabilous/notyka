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
