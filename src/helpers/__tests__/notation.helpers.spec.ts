import { describe, expect, it } from 'vitest';
import {
	convertNoteToSystem,
	getNotesForSystem,
	isRecognizedNote,
	parseNoteToken,
	resolvePitchStepIndex,
} from '@/helpers/notation.helpers';
import { NOTE_NAMING_SYSTEM_IDS } from '@/types/editor.types';

describe('notation.helpers', () => {
	describe('getNotesForSystem', () => {
		it('returns 7 notes for each supported naming system', () => {
			for (const systemId of NOTE_NAMING_SYSTEM_IDS) {
				const notes = getNotesForSystem(systemId);
				expect(notes).toHaveLength(7);
			}
		});

		it('matches canonical scales', () => {
			expect(getNotesForSystem('solfege-uk')).toEqual([
				'До',
				'Ре',
				'Мі',
				'Фа',
				'Соль',
				'Ля',
				'Сі',
			]);
			expect(getNotesForSystem('solfege-it')).toEqual([
				'Do',
				'Re',
				'Mi',
				'Fa',
				'Sol',
				'La',
				'Si',
			]);
			expect(getNotesForSystem('english')).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
			expect(getNotesForSystem('german')).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'H']);
			expect(getNotesForSystem('degrees')).toEqual(['1', '2', '3', '4', '5', '6', '7']);
			expect(getNotesForSystem('degrees-roman')).toEqual([
				'I',
				'II',
				'III',
				'IV',
				'V',
				'VI',
				'VII',
			]);
		});
	});

	describe('parseNoteToken & resolvePitchStepIndex', () => {
		it('parses base notes across Ukrainian, Italian, English, German, and degrees', () => {
			expect(parseNoteToken('До')).toEqual({ base: 'До', accidental: '', stepIndex: 0 });
			expect(parseNoteToken('do')).toEqual({ base: 'do', accidental: '', stepIndex: 0 });
			expect(parseNoteToken('C')).toEqual({ base: 'C', accidental: '', stepIndex: 0 });
			expect(parseNoteToken('1')).toEqual({ base: '1', accidental: '', stepIndex: 0 });
			expect(parseNoteToken('I')).toEqual({ base: 'I', accidental: '', stepIndex: 0 });

			expect(parseNoteToken('Мі')).toEqual({ base: 'Мі', accidental: '', stepIndex: 2 });
			expect(parseNoteToken('Mi')).toEqual({ base: 'Mi', accidental: '', stepIndex: 2 });
			expect(parseNoteToken('e')).toEqual({ base: 'e', accidental: '', stepIndex: 2 });
			expect(parseNoteToken('3')).toEqual({ base: '3', accidental: '', stepIndex: 2 });

			expect(parseNoteToken('Соль')).toEqual({ base: 'Соль', accidental: '', stepIndex: 4 });
			expect(parseNoteToken('Sol')).toEqual({ base: 'Sol', accidental: '', stepIndex: 4 });
			expect(parseNoteToken('G')).toEqual({ base: 'G', accidental: '', stepIndex: 4 });

			expect(parseNoteToken('Сі')).toEqual({ base: 'Сі', accidental: '', stepIndex: 6 });
			expect(parseNoteToken('Si')).toEqual({ base: 'Si', accidental: '', stepIndex: 6 });
			expect(parseNoteToken('B')).toEqual({ base: 'B', accidental: '', stepIndex: 6 });
			expect(parseNoteToken('H')).toEqual({ base: 'H', accidental: '', stepIndex: 6 });
			expect(parseNoteToken('7')).toEqual({ base: '7', accidental: '', stepIndex: 6 });
			expect(parseNoteToken('vii')).toEqual({ base: 'vii', accidental: '', stepIndex: 6 });
		});

		it('parses notes with Unicode accidentals (♯, ♭)', () => {
			expect(parseNoteToken('До♯')).toEqual({ base: 'До', accidental: '♯', stepIndex: 0 });
			expect(parseNoteToken('Фа♯')).toEqual({ base: 'Фа', accidental: '♯', stepIndex: 3 });
			expect(parseNoteToken('Сі♭')).toEqual({ base: 'Сі', accidental: '♭', stepIndex: 6 });
			expect(parseNoteToken('B♭')).toEqual({ base: 'B', accidental: '♭', stepIndex: 6 });
		});

		it('parses notes with ASCII accidentals (#, b)', () => {
			expect(parseNoteToken('C#')).toEqual({ base: 'C', accidental: '#', stepIndex: 0 });
			expect(parseNoteToken('F#')).toEqual({ base: 'F', accidental: '#', stepIndex: 3 });
			expect(parseNoteToken('Bb')).toEqual({ base: 'B', accidental: 'b', stepIndex: 6 });
			expect(parseNoteToken('Eb')).toEqual({ base: 'E', accidental: 'b', stepIndex: 2 });
			expect(parseNoteToken('1#')).toEqual({ base: '1', accidental: '#', stepIndex: 0 });
		});

		it('resolves pitch step index correctly or returns null for unknown strings', () => {
			expect(resolvePitchStepIndex('До')).toBe(0);
			expect(resolvePitchStepIndex('Ре')).toBe(1);
			expect(resolvePitchStepIndex('Мі')).toBe(2);
			expect(resolvePitchStepIndex('Фа')).toBe(3);
			expect(resolvePitchStepIndex('Соль')).toBe(4);
			expect(resolvePitchStepIndex('Ля')).toBe(5);
			expect(resolvePitchStepIndex('Сі')).toBe(6);
			expect(resolvePitchStepIndex('unknown')).toBeNull();
			expect(resolvePitchStepIndex('')).toBeNull();
		});

		it('checks note recognition correctly via isRecognizedNote', () => {
			expect(isRecognizedNote('До')).toBe(true);
			expect(isRecognizedNote('C#')).toBe(true);
			expect(isRecognizedNote('Bb')).toBe(true);
			expect(isRecognizedNote('7')).toBe(true);
			expect(isRecognizedNote('guitar')).toBe(false);
			expect(isRecognizedNote('')).toBe(false);
		});
	});

	describe('convertNoteToSystem', () => {
		it('converts notes between systems preserving base pitch', () => {
			expect(convertNoteToSystem('До', 'english')).toBe('C');
			expect(convertNoteToSystem('До', 'german')).toBe('C');
			expect(convertNoteToSystem('До', 'solfege-it')).toBe('Do');
			expect(convertNoteToSystem('До', 'degrees')).toBe('1');
			expect(convertNoteToSystem('До', 'degrees-roman')).toBe('I');

			expect(convertNoteToSystem('Сі', 'english')).toBe('B');
			expect(convertNoteToSystem('Сі', 'german')).toBe('H');
			expect(convertNoteToSystem('H', 'english')).toBe('B');
			expect(convertNoteToSystem('B', 'solfege-uk')).toBe('Сі');
			expect(convertNoteToSystem('7', 'solfege-it')).toBe('Si');
			expect(convertNoteToSystem('VII', 'solfege-uk')).toBe('Сі');
		});

		it('preserves accidental characters through conversion', () => {
			expect(convertNoteToSystem('До♯', 'english')).toBe('C♯');
			expect(convertNoteToSystem('Фа#', 'solfege-uk')).toBe('Фа#');
			expect(convertNoteToSystem('Bb', 'solfege-uk')).toBe('Сіb');
			expect(convertNoteToSystem('B♭', 'german')).toBe('H♭');
			expect(convertNoteToSystem('1#', 'english')).toBe('C#');
		});

		it('returns unrecognized strings unchanged', () => {
			expect(convertNoteToSystem('custom_stamp', 'english')).toBe('custom_stamp');
			expect(convertNoteToSystem('text', 'solfege-uk')).toBe('text');
		});
	});
});
