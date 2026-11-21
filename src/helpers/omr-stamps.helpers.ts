import { createId } from '@/helpers/id.helpers';
import { ColorPair } from '@/helpers/tool-style.helpers';
import { RecognizedNote } from '@/services/omr/omr.types';
import { StampCategory, StampItem } from '@/types/editor.types';

export interface ConvertNotesOptions {
	categoryColors?: Partial<Record<StampCategory, ColorPair>>;
	badgeMode?: boolean;
	customSize?: number;
	/** Canvas unit scale U: a stamp font is `size * 2 * U` px, so pixel sizes are divided by it */
	unitScale?: number;
}

/**
 * Converts recognized sheet music notes into ready-to-render canvas StampItem objects.
 */
export function convertRecognizedNotesToStamps(
	notes: readonly RecognizedNote[],
	options: ConvertNotesOptions = {},
): StampItem[] {
	const mainColor = options.categoryColors?.notes?.main ?? '#ef4444';
	const strokeColor = options.categoryColors?.notes?.stroke ?? 'transparent';
	const badgeMode = options.badgeMode ?? false;
	const unitScale = options.unitScale && options.unitScale > 0 ? options.unitScale : 1;

	return notes.map((note) => ({
		id: createId('st_omr'),
		x: note.stampX,
		y: note.stampY,
		//! suggestedSize — у пікселях зображення; без ділення на U штамп на великому аркуші виходив у рази більшим за ноту
		size: options.customSize ?? Math.max(1, Math.round(note.suggestedSize / unitScale)),
		text: note.noteName,
		mainColor,
		strokeColor,
		category: 'notes' as const,
		badgeMode,
		rotation: 0,
	}));
}
