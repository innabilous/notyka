import {
	NOTE_NAMING_SYSTEM_IDS,
	NoteNamingSystem,
	SelectFilterCategory,
	StampCategory,
} from '@/types/editor.types';

export { NOTE_NAMING_SYSTEM_IDS };

export const STAMP_CATEGORIES: readonly { id: StampCategory; label: string }[] = [
	{ id: 'notes', label: 'Ноти' },
	{ id: 'chords', label: 'Акорди' },
	{ id: 'count', label: 'Рахунок' },
	{ id: 'clefs', label: 'Ключі' },
	{ id: 'rests', label: 'Паузи' },
	{ id: 'meter', label: 'Розміри' },
	{ id: 'barmarks', label: 'Такти' },
	{ id: 'custom', label: 'Власні' },
	{ id: 'text', label: 'Текст' },
	{ id: 'draw', label: 'Малюнок' },
	{ id: 'shapes', label: 'Фігури' },
] as const;

export const SELECT_FILTER_CATEGORIES: readonly { id: SelectFilterCategory; label: string }[] = [
	{ id: 'all', label: 'Всі' },
	...STAMP_CATEGORIES,
] as const;

export interface NoteNamingSystemConfig {
	id: NoteNamingSystem;
	label: string;
	example: string;
	notes: readonly string[];
}

export const DEFAULT_NOTE_NAMING_SYSTEM: NoteNamingSystem = 'solfege-uk';

export const NOTE_NAMING_SYSTEM_CONFIGS: Record<NoteNamingSystem, NoteNamingSystemConfig> = {
	'solfege-uk': {
		id: 'solfege-uk',
		label: 'Складова (укр)',
		example: 'До, Ре, Мі, Фа, Соль, Ля, Сі',
		notes: ['До', 'Ре', 'Мі', 'Фа', 'Соль', 'Ля', 'Сі'],
	},
	'solfege-it': {
		id: 'solfege-it',
		label: 'Складова (італ)',
		example: 'Do, Re, Mi, Fa, Sol, La, Si',
		notes: ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'],
	},
	english: {
		id: 'english',
		label: 'Англійська (C, D, E, B)',
		example: 'C, D, E, F, G, A, B',
		notes: ['C', 'D', 'E', 'F', 'G', 'A', 'B'],
	},
	german: {
		id: 'german',
		label: 'Німецька (C, D, E, H)',
		example: 'C, D, E, F, G, A, H',
		notes: ['C', 'D', 'E', 'F', 'G', 'A', 'H'],
	},
	degrees: {
		id: 'degrees',
		label: 'Ступенева (1, 2, 3...)',
		example: '1, 2, 3, 4, 5, 6, 7',
		notes: ['1', '2', '3', '4', '5', '6', '7'],
	},
	'degrees-roman': {
		id: 'degrees-roman',
		label: 'Ступенева (I, II, III...)',
		example: 'I, II, III, IV, V, VI, VII',
		notes: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'],
	},
} as const;

export const NOTES: readonly string[] = NOTE_NAMING_SYSTEM_CONFIGS['solfege-uk'].notes;
export const ACCIDENTALS = ['♯', '♭'] as const;

export const CHORD_ROOTS: readonly string[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
export const CHORD_ACCIDENTALS = ['#', 'b'] as const;

export const CHORD_QUALITIES = ['m', '7', 'maj7', 'm7', 'sus4', 'sus2', 'dim', 'aug'] as const;

export const CHORD_EXTENSIONS = ['6', 'm6', '9', 'maj9', 'm9', 'add9', '11', '5'] as const;

export const CLEF_ITEMS: readonly string[] = ['𝄞', '𝄢', '𝄡', '𝄪', '8va', '8vb'];

export const REST_ITEMS: readonly string[] = ['𝄻', '𝄼', '𝄽', '𝄾', '𝄿'];

export const METER_ITEMS: readonly string[] = ['4/4', '3/4', '2/4', '6/8', '3/8', '2/2', 'C', '₵'];

export const BARMARK_ITEMS: readonly string[] = [
	'|',
	'||',
	'𝄂',
	'𝄆',
	'𝄇',
	'𝄐',
	'>',
	'p',
	'pp',
	'mp',
	'mf',
	'f',
	'ff',
	'sfz',
	'cresc.',
	'dim.',
];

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
