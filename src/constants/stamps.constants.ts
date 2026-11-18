import { SelectFilterCategory, StampCategory } from '@/types/editor.types';

export const STAMP_CATEGORIES: readonly { id: StampCategory; label: string }[] = [
	{ id: 'notes', label: 'Ноти' },
	{ id: 'chords', label: 'Акорди' },
	{ id: 'count', label: 'Рахунок' },
	{ id: 'custom', label: 'Власні' },
	{ id: 'text', label: 'Текст' },
	{ id: 'draw', label: 'Малюнок' },
	{ id: 'shapes', label: 'Фігури' },
] as const;

export const SELECT_FILTER_CATEGORIES: readonly { id: SelectFilterCategory; label: string }[] = [
	{ id: 'all', label: 'Всі' },
	...STAMP_CATEGORIES,
] as const;

export const NOTES: readonly string[] = ['До', 'Ре', 'Мі', 'Фа', 'Соль', 'Ля', 'Сі'];
export const ACCIDENTALS = ['♯', '♭'] as const;

export const CHORD_ROOTS: readonly string[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
export const CHORD_ACCIDENTALS = ['#', 'b'] as const;

export const CHORD_QUALITIES = ['m', '7', 'maj7', 'm7', 'sus4', 'sus2', 'dim', 'aug'] as const;

export const CHORD_EXTENSIONS = ['6', 'm6', '9', 'maj9', 'm9', 'add9', '11', '5'] as const;

export const COUNT_ITEMS: readonly string[] = [
	'1',
	'2',
	'3',
	'4',
	'5',
	'6',
	'7',
	'8',
	'і',
	'та',
	'на',
];

// Default 16-step auto-count pattern (1, 2, 3, 4 on downbeats with empty sub-steps)
export const DEFAULT_COUNT_PATTERN: readonly string[] = [
	'1',
	'',
	'',
	'',
	'2',
	'',
	'',
	'',
	'3',
	'',
	'',
	'',
	'4',
	'',
	'',
	'',
];

export const MAX_COUNT_PATTERN_LENGTH = 64;
export const MIN_COUNT_PATTERN_LENGTH = 16;
export const COUNT_PATTERN_STEP = 16;
