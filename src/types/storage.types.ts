import { InterfaceSet } from '@/helpers/interface-mode.helpers';
import {
	AutoCountItem,
	CanvasLayerItem,
	NoteNamingSystem,
	RulerItem,
	EraserMode,
	SelectionMode,
	SelectionShape,
	ShapeType,
	StampItem,
	StampCategory,
	StrokeItem,
	ToolMode,
} from './editor.types';

export interface EditorSettings {
	/** Shape version of these settings, see `SETTINGS_VERSION` */
	settingsVersion: number;
	currentMode: ToolMode;
	toolSizes: Record<ToolMode, number>;
	toolColors: Record<'pencil' | 'stamp', { main: string; stroke: string }>;
	//! Типізуємо ключі StampCategory замість string
	categoryColors?: Partial<Record<StampCategory, { main: string; stroke: string }>>;
	selectedNote: string;
	selectedAccidental: string;
	noteNamingSystem?: NoteNamingSystem;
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
	visibleTools?: Record<ToolMode, boolean>;
	visibleStampCategories?: Record<StampCategory, boolean>;
	/** Remembered «custom» interface set, restored when the user returns from a preset */
	customInterface: InterfaceSet | null;
	rulersVisible?: boolean;
	rulersSnap?: boolean;
	rulersSnapItems?: boolean;
	rulersAttachContent?: boolean;
	rulersShowDistance?: boolean;
	rulersLockEqualDistance?: boolean;
	compactRulers?: boolean;
	selectionShape?: SelectionShape;
	selectionMode?: SelectionMode;
	/** Show the rectangle shape in the select panel (off: always the lasso) */
	selectRectEnabled: boolean;
	/** Show the «Перетин» mode in the select panel (off: always «Повністю») */
	selectIntersectEnabled: boolean;
	/** What the eraser wipes after the first item it touches */
	eraserMode: EraserMode;
	customText?: string;
	selectedShape: ShapeType;
	shapeSizes: Record<ShapeType, number>;
	shapeColors: Record<ShapeType, { main: string; stroke: string }>;
	selectedCount: string;
	selectedCustom: string;
	drawDuplicateMode: boolean;
	isAutoCountMode?: boolean;
	countPattern?: string[];
	autoCountSequence?: AutoCountItem[];
}

/** Layer of a saved history step: strokes are indices into the shared `ProjectHistory.strokes` pool */
export type ProjectHistoryLayer =
	| { type: 'stroke'; id: string; strokes: number[] }
	| { type: 'stamp'; id: string; stamp: StampItem };

export interface ProjectHistoryEntry {
	rulers: RulerItem[];
	// Indices into `ProjectHistory.strokes`
	erasers: number[];
	layers: ProjectHistoryLayer[];
}

/**
 * Undo history of a project. Every stroke is stored once in `strokes`; steps only reference it by
 * index, so many steps cost little more than the strokes themselves.
 */
export interface ProjectHistory {
	strokes: StrokeItem[];
	entries: ProjectHistoryEntry[];
	// Index of the current entry in `entries`
	step: number;
}

/** What the projects list needs; the heavy body (strokes, history, background) is read only on open */
export interface ProjectMeta {
	id: string;
	title: string;
	updatedAt: number;
	thumbnail: string;
	hasImage: boolean;
	stampCount: number;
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
	history: ProjectHistory;
	rulers: RulerItem[];
	width: number;
	height: number;
	cssW: number;
	cssH: number;
	unitScale: number;
	/** Canvas size relative to the loaded photo (1 without a photo): above 1 when a small photo was enlarged */
	sourceScale: number;
	countPattern?: string[];
}
