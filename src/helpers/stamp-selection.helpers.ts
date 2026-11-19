import { COUNT_ITEMS, DEFAULT_NOTE_NAMING_SYSTEM } from '@/constants/stamps.constants';
import { ChordParts, parseChordText } from '@/helpers/chord.helpers';
import { getNotesForSystem, parseNoteToken } from '@/helpers/notation.helpers';
import { getStampCategory } from '@/helpers/stamp.helpers';
import { NoteNamingSystem, ShapeType, StampCategory, StampItem } from '@/types/editor.types';

export interface SelectedShapeSettings {
	type: ShapeType;
	size: number;
	main: string;
	stroke: string;
}

/**
 * What the tool panels have to show for a stamp the user picked on the canvas.
 * A field is present only when that panel must change; absent means "leave it as it is".
 */
export interface StampSelectionPatch {
	/** Category panel to open (an auto-count stamp always opens the count panel) */
	stampCategory: StampCategory;
	/** Category whose remembered colors take the stamp's colors */
	colorCategory: StampCategory;
	size: number;
	main: string;
	stroke: string;
	text: string;
	note?: { note: string; accidental: string };
	count?: string;
	custom?: string;
	customText?: string;
	chord?: ChordParts;
	shape?: SelectedShapeSettings;
	/** The stamp belongs to the auto-count sequence; its step is `index` (absent for a legacy stamp) */
	autoCount?: { index: number | undefined };
}

const DEFAULT_SHAPE_SIZE = 2;
const DEFAULT_SHAPE_STROKE = '#ef4444';

function parseShape(stamp: StampItem): SelectedShapeSettings | null {
	if (!stamp.shapeType) return null;
	return {
		type: stamp.shapeType,
		size: stamp.strokeWidth || stamp.size || DEFAULT_SHAPE_SIZE,
		main: stamp.mainColor || 'transparent',
		stroke: stamp.strokeColor || DEFAULT_SHAPE_STROKE,
	};
}

/** Works out the panel state that matches a stamp, without touching any state */
export function deriveSelectionFromStamp(
	stamp: StampItem,
	activeSystem: NoteNamingSystem = DEFAULT_NOTE_NAMING_SYSTEM,
): StampSelectionPatch {
	const category = getStampCategory(stamp);
	const patch: StampSelectionPatch = {
		stampCategory: stamp.isAutoCount ? 'count' : category,
		colorCategory: category,
		size: stamp.size,
		main: stamp.mainColor,
		stroke: stamp.strokeColor,
		text: stamp.text,
	};

	if (category === 'notes') {
		// A text that is not a note (e.g. a word that happens to start with one) leaves the note panel alone
		const parsed = parseNoteToken(stamp.text);
		if (parsed) {
			const activeNotes = getNotesForSystem(activeSystem);
			patch.note = {
				note: activeNotes[parsed.stepIndex] ?? parsed.base,
				accidental: parsed.accidental,
			};
		}
	} else if (category === 'count') {
		if (COUNT_ITEMS.includes(stamp.text)) patch.count = stamp.text;
	} else if (category === 'custom') {
		patch.custom = stamp.text;
	} else if (category === 'text') {
		patch.customText = stamp.text;
	} else if (category === 'chords') {
		//! Відновлюємо всю панель акорду (знак, модифікатор, бас), а не лише корінь
		const chord = parseChordText(stamp.text);
		if (chord) patch.chord = chord;
	} else if (category === 'shapes') {
		const shape = parseShape(stamp);
		if (shape) patch.shape = shape;
	}

	if (stamp.isAutoCount) patch.autoCount = { index: stamp.autoCountIndex };
	return patch;
}
