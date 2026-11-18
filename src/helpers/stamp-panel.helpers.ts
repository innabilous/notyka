import { ChordParts } from '@/helpers/chord.helpers';
import { StampSelectionPatch } from '@/helpers/stamp-selection.helpers';
import { EditorSettings } from '@/types/storage.types';

export interface StampPanelState {
	selectedNote: string;
	selectedAccidental: string;
	selectedChordRoot: string;
	selectedChordAccidental: string;
	selectedChordModifier: string;
	selectedChordSlash: boolean;
	selectedChordBassRoot: string;
	selectedChordBassAccidental: string;
	selectedCount: string;
	selectedCustom: string;
	customText: string;
}

export const DEFAULT_STAMP_PANEL_STATE: Readonly<StampPanelState> = {
	selectedNote: 'До',
	selectedAccidental: '',
	selectedChordRoot: 'A',
	selectedChordAccidental: '',
	selectedChordModifier: '',
	selectedChordSlash: false,
	selectedChordBassRoot: '',
	selectedChordBassAccidental: '',
	selectedCount: '1',
	selectedCustom: '',
	customText: 'Текст',
};

export type SavedStampPanelSettings = Partial<
	Pick<
		EditorSettings,
		| 'selectedNote'
		| 'selectedAccidental'
		| 'selectedChordRoot'
		| 'selectedChordAccidental'
		| 'selectedChordModifier'
		| 'selectedChordSlash'
		| 'selectedChordBassRoot'
		| 'selectedChordBassAccidental'
		| 'selectedCount'
		| 'selectedCustom'
		| 'customText'
	>
>;

export interface PersistentStampPanelSettings {
	selectedNote: string;
	selectedAccidental: string;
	selectedChordRoot: string;
	selectedChordAccidental: string;
	selectedChordModifier: string;
	selectedChordSlash: boolean;
	selectedChordBassRoot: string;
	selectedChordBassAccidental: string;
	selectedCount: string;
	selectedCustom: string;
	customText: string;
}

export function toSavedStampPanel(state: StampPanelState): PersistentStampPanelSettings {
	return {
		selectedNote: state.selectedNote,
		selectedAccidental: state.selectedAccidental,
		selectedChordRoot: state.selectedChordRoot,
		selectedChordAccidental: state.selectedChordAccidental,
		selectedChordModifier: state.selectedChordModifier,
		selectedChordSlash: state.selectedChordSlash,
		selectedChordBassRoot: state.selectedChordBassRoot,
		selectedChordBassAccidental: state.selectedChordBassAccidental,
		selectedCount: state.selectedCount,
		selectedCustom: state.selectedCustom,
		customText: state.customText,
	};
}

/** Restores saved values if present, preserving current ones for unspecified keys */
export function mergeSavedStampPanel(
	current: StampPanelState,
	saved: SavedStampPanelSettings,
): StampPanelState {
	return {
		selectedNote: saved.selectedNote ?? current.selectedNote,
		selectedAccidental: saved.selectedAccidental ?? current.selectedAccidental,
		selectedChordRoot: saved.selectedChordRoot ?? current.selectedChordRoot,
		selectedChordAccidental: saved.selectedChordAccidental ?? current.selectedChordAccidental,
		selectedChordModifier: saved.selectedChordModifier ?? current.selectedChordModifier,
		selectedChordSlash: saved.selectedChordSlash ?? current.selectedChordSlash,
		selectedChordBassRoot: saved.selectedChordBassRoot ?? current.selectedChordBassRoot,
		selectedChordBassAccidental:
			saved.selectedChordBassAccidental ?? current.selectedChordBassAccidental,
		selectedCount: saved.selectedCount ?? current.selectedCount,
		selectedCustom: saved.selectedCustom ?? current.selectedCustom,
		customText: saved.customText ?? current.customText,
	};
}

/** Updates panel state according to patch derived from a stamp picked on the canvas */
export function applyPatchToStampPanel(
	current: StampPanelState,
	patch: StampSelectionPatch,
): StampPanelState {
	const next: StampPanelState = { ...current };

	if (patch.note) {
		next.selectedNote = patch.note.note;
		next.selectedAccidental = patch.note.accidental;
	}
	if (patch.chord) {
		next.selectedChordRoot = patch.chord.root;
		next.selectedChordAccidental = patch.chord.accidental;
		next.selectedChordModifier = patch.chord.modifier;
		next.selectedChordSlash = patch.chord.hasSlash;
		next.selectedChordBassRoot = patch.chord.bassRoot;
		next.selectedChordBassAccidental = patch.chord.bassAccidental;
	}
	if (patch.count !== undefined) {
		next.selectedCount = patch.count;
	}
	if (patch.custom !== undefined) {
		next.selectedCustom = patch.custom;
	}
	if (patch.customText !== undefined) {
		next.customText = patch.customText;
	}

	return next;
}

/** Updates chord fields with partial changes */
export function updateChordInStampPanel(
	current: StampPanelState,
	changes: Partial<ChordParts>,
): StampPanelState {
	return {
		...current,
		selectedChordRoot: changes.root ?? current.selectedChordRoot,
		selectedChordAccidental: changes.accidental ?? current.selectedChordAccidental,
		selectedChordModifier: changes.modifier ?? current.selectedChordModifier,
		selectedChordSlash: changes.hasSlash ?? current.selectedChordSlash,
		selectedChordBassRoot: changes.bassRoot ?? current.selectedChordBassRoot,
		selectedChordBassAccidental: changes.bassAccidental ?? current.selectedChordBassAccidental,
	};
}
