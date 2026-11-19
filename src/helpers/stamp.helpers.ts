import {
	BARMARK_ITEMS,
	CHORD_ROOTS,
	CLEF_ITEMS,
	COUNT_ITEMS,
	METER_ITEMS,
	NOTES,
	REST_ITEMS,
} from '@/constants/stamps.constants';
import { StampCategory, StampItem } from '@/types/editor.types';

export function getStampCategory(stamp: StampItem): StampCategory {
	if (stamp.category) return stamp.category;
	if (stamp.shapeType) return 'shapes';
	if (stamp.isDrawing) return 'draw';
	if (stamp.isAutoCount) return 'count';
	const t = (stamp.text || '').trim();
	if (NOTES.some((n) => t.startsWith(n))) return 'notes';
	if (COUNT_ITEMS.includes(t)) return 'count';
	if (CLEF_ITEMS.some((c) => t === c || t.startsWith(c))) return 'clefs';
	if (REST_ITEMS.includes(t)) return 'rests';
	if (METER_ITEMS.includes(t)) return 'meter';
	if (BARMARK_ITEMS.includes(t)) return 'barmarks';
	if (CHORD_ROOTS.some((r) => t.startsWith(r))) return 'chords';
	return 'custom';
}

export function getStampFont(size: number, U: number): string {
	return `bold ${size * 2 * U}px system-ui, -apple-system, sans-serif`;
}
