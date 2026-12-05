import { createId } from '@/helpers/id.helpers';
import { convertNoteToSystem } from '@/helpers/notation.helpers';
import { getStampCategory } from '@/helpers/stamp.helpers';
import { ColorPair } from '@/helpers/tool-style.helpers';
import { RecognizedNote } from '@/services/omr/omr.types';
import { AutoStampOrigin, StampCategory, StampItem } from '@/types/editor.types';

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

	return notes.map((note) =>
		withAutoOrigin({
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
		}),
	);
}

/** Snapshot of the fields a user can change on an auto-annotated stamp */
function snapshotStamp(stamp: StampItem): AutoStampOrigin {
	return {
		x: stamp.x,
		y: stamp.y,
		size: stamp.size,
		text: stamp.text,
		mainColor: stamp.mainColor,
		strokeColor: stamp.strokeColor,
		rotation: stamp.rotation ?? 0,
	};
}

function withAutoOrigin(stamp: StampItem): StampItem {
	return { ...stamp, autoOrigin: snapshotStamp(stamp) };
}

// Switching the naming system rewrites every note, which is not a manual edit
function sameNote(a: string, b: string): boolean {
	return a === b || convertNoteToSystem(a, 'english') === convertNoteToSystem(b, 'english');
}

/** True for an auto-annotated stamp nobody has moved, resized, recolored or renamed */
export function isUntouchedAutoStamp(stamp: StampItem): boolean {
	const origin = stamp.autoOrigin;
	if (!origin) return false;
	const now = snapshotStamp(stamp);
	return (
		now.x === origin.x &&
		now.y === origin.y &&
		now.size === origin.size &&
		now.mainColor === origin.mainColor &&
		now.strokeColor === origin.strokeColor &&
		now.rotation === origin.rotation &&
		sameNote(now.text, origin.text)
	);
}

/** Share of a stamp size within which two notes count as the same spot */
const OVERLAP_FACTOR = 0.6;

export interface AutoStampMerge {
	/** Untouched auto stamps of the previous run */
	removeIds: Set<string>;
	/** New stamps that do not land on a note the user kept */
	add: StampItem[];
}

/**
 * Plans a repeated auto-annotate: replaces untouched auto stamps, keeps edited and manual ones,
 * and skips new notes that would sit on top of a kept note.
 * @param unitScale canvas unit scale U (a stamp of size S is about S * U px across)
 */
export function mergeAutoStamps(
	existing: readonly StampItem[],
	incoming: readonly StampItem[],
	unitScale = 1,
): AutoStampMerge {
	const removeIds = new Set<string>();
	const anchors: { x: number; y: number; size: number }[] = [];

	for (const stamp of existing) {
		if (isUntouchedAutoStamp(stamp)) {
			removeIds.add(stamp.id);
			continue;
		}
		if (getStampCategory(stamp) !== 'notes') continue;
		anchors.push({ x: stamp.x, y: stamp.y, size: stamp.size });
		//! Виправлену вручну ноту могли посунути — нова не має лягти й на її старе місце
		if (stamp.autoOrigin) {
			anchors.push({
				x: stamp.autoOrigin.x,
				y: stamp.autoOrigin.y,
				size: stamp.autoOrigin.size,
			});
		}
	}

	//! Поріг менший за розмір ноти: сусідні ноти акорду стоять щільно й не мають зникати
	const scale = (unitScale > 0 ? unitScale : 1) * OVERLAP_FACTOR;
	const add = incoming.filter(
		(stamp) =>
			!anchors.some(
				(anchor) =>
					Math.hypot(stamp.x - anchor.x, stamp.y - anchor.y) <
					Math.max(stamp.size, anchor.size) * scale,
			),
	);
	return { removeIds, add };
}
