import {
	AutoCountItem,
	CanvasLayerItem,
	RulerItem,
	SelectionMode,
	SelectionShape,
	StampCategory,
	StrokeItem,
	ToolMode,
} from './editor.types';

export interface EditorSettings {
	currentMode: ToolMode;
	toolSizes: Record<ToolMode, number>;
	toolColors: Record<'pencil' | 'stamp', { main: string; stroke: string }>;
	categoryColors?: Record<string, { main: string; stroke: string }>;
	selectedNote: string;
	selectedAccidental: string;
	selectedChordRoot?: string;
	selectedChordAccidental?: string;
	selectedChordModifier?: string;
	selectedChordSlash?: boolean;
	selectedChordBassRoot?: string;
	selectedChordBassAccidental?: string;
	stampBadgeMode?: boolean;
	activeStampText?: string;
	stampCategory?: StampCategory;
	customStamps?: string[];
	sizeLocked: boolean;
	noteSizes: Record<string, number>;
	deleteBtnOn: boolean;
	resizeHandlesOn?: boolean;
	visibleTools?: Record<ToolMode, boolean>;
	visibleStampCategories?: Record<StampCategory, boolean>;
	rulersVisible?: boolean;
	rulersSnap?: boolean;
	rulersSnapItems?: boolean;
	rulersAttachContent?: boolean;
	rulersShowDistance?: boolean;
	rulersLockEqualDistance?: boolean;
	compactRulers?: boolean;
	areaSelectEnabled?: boolean;
	selectionShape?: SelectionShape;
	selectionMode?: SelectionMode;
	customText?: string;
	isAutoCountMode?: boolean;
	countPattern?: string[];
	autoCountSequence?: AutoCountItem[];
}

export interface ProjectItem {
	id: string;
	title: string;
	updatedAt: number;
	thumbnail: string;
	hasImage: boolean;
	bgDataUrl: string | null;
	// Strokes and stamps in z-order; strokes are stored as data, not as pixels
	layers: CanvasLayerItem[];
	erasers: StrokeItem[];
	rulers: RulerItem[];
	width: number;
	height: number;
	cssW: number;
	cssH: number;
	unitScale: number;
	countPattern?: string[];
}
