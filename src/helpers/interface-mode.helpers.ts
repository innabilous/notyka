import { STAMP_CATEGORY_IDS, StampCategory, TOOL_MODES, ToolMode } from '@/types/editor.types';

/**
 * Interface modes: ready-made sets of visible tools and stamp sections. Any manual change of a
 * switch turns the mode into «Власний» (custom); that set is remembered, so the user can try
 * a preset and come back to their own.
 */

export type InterfacePresetId = 'minimal' | 'basic' | 'full';
export type InterfaceMode = InterfacePresetId | 'custom';

export interface InterfaceSet {
	visibleTools: Record<ToolMode, boolean>;
	visibleStampCategories: Record<StampCategory, boolean>;
}

const ALL_TOOLS: Record<ToolMode, boolean> = {
	select: true,
	pencil: true,
	stamp: true,
	ruler: true,
	eraser: true,
};

const NO_CATEGORIES: Record<StampCategory, boolean> = {
	notes: false,
	chords: false,
	count: false,
	clefs: false,
	rests: false,
	meter: false,
	barmarks: false,
	custom: false,
	text: false,
	draw: false,
	shapes: false,
};

export const INTERFACE_PRESETS: Record<InterfacePresetId, InterfaceSet> = {
	// Notes, chords and counting: enough to sign a sheet
	minimal: {
		visibleTools: { ...ALL_TOOLS },
		visibleStampCategories: { ...NO_CATEGORIES, notes: true, chords: true, count: true },
	},
	// Every music section and text, without free drawing and shapes
	basic: {
		visibleTools: { ...ALL_TOOLS },
		visibleStampCategories: {
			...NO_CATEGORIES,
			notes: true,
			chords: true,
			count: true,
			clefs: true,
			rests: true,
			meter: true,
			barmarks: true,
			text: true,
		},
	},
	full: {
		visibleTools: { ...ALL_TOOLS },
		visibleStampCategories: {
			notes: true,
			chords: true,
			count: true,
			clefs: true,
			rests: true,
			meter: true,
			barmarks: true,
			custom: true,
			text: true,
			draw: true,
			shapes: true,
		},
	},
};

export const INTERFACE_PRESET_IDS: readonly InterfacePresetId[] = ['minimal', 'basic', 'full'];

export const INTERFACE_MODE_LABELS: Record<InterfaceMode, string> = {
	minimal: 'Мінімальний',
	basic: 'Базовий',
	full: 'Повний',
	custom: 'Власний',
};

function sameFlags<K extends string>(
	keys: readonly K[],
	a: Record<K, boolean>,
	b: Record<K, boolean>,
): boolean {
	return keys.every((key) => a[key] === b[key]);
}

export function isSameInterfaceSet(a: InterfaceSet, b: InterfaceSet): boolean {
	return (
		sameFlags(TOOL_MODES, a.visibleTools, b.visibleTools) &&
		sameFlags(STAMP_CATEGORY_IDS, a.visibleStampCategories, b.visibleStampCategories)
	);
}

/** The preset the current switches match, or «custom» */
export function detectInterfaceMode(current: InterfaceSet): InterfaceMode {
	return (
		INTERFACE_PRESET_IDS.find((id) => isSameInterfaceSet(current, INTERFACE_PRESETS[id])) ??
		'custom'
	);
}

export function cloneInterfaceSet(set: InterfaceSet): InterfaceSet {
	return {
		visibleTools: { ...set.visibleTools },
		visibleStampCategories: { ...set.visibleStampCategories },
	};
}

/**
 * Switching modes. Leaving a custom set remembers it; choosing «custom» brings it back.
 * Returns the set to apply and the remembered custom set
 */
export function switchInterfaceMode(
	target: InterfaceMode,
	current: InterfaceSet,
	savedCustom: InterfaceSet | null,
): { next: InterfaceSet; savedCustom: InterfaceSet | null } {
	const remembered =
		detectInterfaceMode(current) === 'custom' ? cloneInterfaceSet(current) : savedCustom;
	if (target === 'custom') {
		return {
			next: remembered ? cloneInterfaceSet(remembered) : cloneInterfaceSet(current),
			savedCustom: remembered,
		};
	}
	return { next: cloneInterfaceSet(INTERFACE_PRESETS[target]), savedCustom: remembered };
}
