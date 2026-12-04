import { ShapeType, StampCategory, StampItem, isShapeStamp } from '@/types/editor.types';
import { getStampCategory } from '@/helpers/stamp.helpers';

/** What to copy from the current stamp: size, outline colour, fill colour */
export type SyncField = 'size' | 'stroke' | 'fill';

/** Which stamps to change: every one in the section, or only the same kind (note, chord, shape type) */
export type SyncScope = 'category' | 'same';

export const SYNC_FIELDS: readonly SyncField[] = ['size', 'stroke', 'fill'];

export interface SyncSource {
	category: StampCategory;
	text: string;
	shapeType?: ShapeType;
	size: number;
	mainColor: string;
	strokeColor: string;
}

/** Whether `stamp` is one the sync should change */
export function isSyncTarget(stamp: StampItem, source: SyncSource, scope: SyncScope): boolean {
	if (getStampCategory(stamp) !== source.category) return false;
	if (scope === 'category') return true;
	//! «Такі самі» для фігур — той самий тип фігури, для решти — той самий текст (До, A/4)
	if (isShapeStamp(stamp)) return stamp.shapeType === (source.shapeType ?? 'rect');
	return stamp.text === source.text;
}

/** Copies the chosen fields from `source` into `stamp`; returns whether anything changed */
export function applySync(
	stamp: StampItem,
	source: SyncSource,
	fields: readonly SyncField[],
): boolean {
	let changed = false;
	if (fields.includes('size')) {
		// A shape's size is its line width
		if (stamp.size !== source.size) changed = true;
		stamp.size = source.size;
		if (isShapeStamp(stamp)) {
			if (stamp.strokeWidth !== source.size) changed = true;
			stamp.strokeWidth = source.size;
		}
	}
	if (fields.includes('stroke') && stamp.strokeColor !== source.strokeColor) {
		stamp.strokeColor = source.strokeColor;
		changed = true;
	}
	if (fields.includes('fill') && stamp.mainColor !== source.mainColor) {
		stamp.mainColor = source.mainColor;
		changed = true;
	}
	return changed;
}

/** Label of the «same kind» scope: `«До»`, `«A/4»`, or the shape type */
export function getSameScopeLabel(
	source: Pick<SyncSource, 'category' | 'text' | 'shapeType'>,
): string {
	if (source.category === 'shapes') {
		if (source.shapeType === 'circle') return 'Лише кола';
		if (source.shapeType === 'arrow') return 'Лише стрілки';
		return 'Лише прямокутники';
	}
	const text = source.text.trim();
	const short = text.length > 12 ? `${text.slice(0, 11)}…` : text;
	return `Лише «${short}»`;
}
