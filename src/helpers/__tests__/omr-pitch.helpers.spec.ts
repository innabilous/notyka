import { describe, expect, it } from 'vitest';
import {
	unifyKeySignatures,
	keyAccidentalFor,
	keySignatureStep,
	resolveStaffStepFromY,
	staffStepToDiatonicIndex,
	staffStepToNoteName,
} from '@/helpers/omr-pitch.helpers';
import { StaffSystem } from '@/services/omr/omr.types';

describe('omr-pitch.helpers', () => {
	const mockStaff: StaffSystem = {
		linesY: [20, 30, 40, 50, 60],
		lineSpacing: 10,
		lineThickness: 1,
		xStart: 10,
		xEnd: 100,
		topY: 20,
		bottomY: 60,
	};

	describe('resolveStaffStepFromY', () => {
		it('resolves bottom line (Y=60) to step 0', () => {
			expect(resolveStaffStepFromY(60, mockStaff)).toBe(0);
		});

		it('resolves space 1 (Y=55) to step 1', () => {
			expect(resolveStaffStepFromY(55, mockStaff)).toBe(1);
		});

		it('resolves line 2 (Y=50) to step 2', () => {
			expect(resolveStaffStepFromY(50, mockStaff)).toBe(2);
		});

		it('resolves top line (Y=20) to step 8', () => {
			expect(resolveStaffStepFromY(20, mockStaff)).toBe(8);
		});

		it('resolves first ledger line below staff (Y=70) to step -2', () => {
			expect(resolveStaffStepFromY(70, mockStaff)).toBe(-2);
		});

		it('resolves notes further below the staff instead of clamping them to C4', () => {
			// B3 = step -3 (below the first ledger line), A3 = step -4 (second ledger line)
			expect(resolveStaffStepFromY(75, mockStaff)).toBe(-3);
			expect(resolveStaffStepFromY(80, mockStaff)).toBe(-4);
		});

		it('resolves first ledger line above staff (Y=10) to step 10', () => {
			expect(resolveStaffStepFromY(10, mockStaff)).toBe(10);
		});
	});

	describe('staffStepToNoteName', () => {
		it('correctly maps C major scale in treble clef (Ukrainian)', () => {
			expect(staffStepToNoteName(-2, 'treble', 'solfege-uk')).toBe('До');
			expect(staffStepToNoteName(-1, 'treble', 'solfege-uk')).toBe('Ре');
			expect(staffStepToNoteName(0, 'treble', 'solfege-uk')).toBe('Мі');
			expect(staffStepToNoteName(1, 'treble', 'solfege-uk')).toBe('Фа');
			expect(staffStepToNoteName(2, 'treble', 'solfege-uk')).toBe('Соль');
			expect(staffStepToNoteName(3, 'treble', 'solfege-uk')).toBe('Ля');
			expect(staffStepToNoteName(4, 'treble', 'solfege-uk')).toBe('Сі');
			expect(staffStepToNoteName(5, 'treble', 'solfege-uk')).toBe('До');
			expect(staffStepToNoteName(8, 'treble', 'solfege-uk')).toBe('Фа');
		});

		it('correctly maps in English naming system', () => {
			expect(staffStepToNoteName(-2, 'treble', 'english')).toBe('C');
			expect(staffStepToNoteName(0, 'treble', 'english')).toBe('E');
			expect(staffStepToNoteName(2, 'treble', 'english')).toBe('G');
			expect(staffStepToNoteName(4, 'treble', 'english')).toBe('B');
		});

		it('correctly maps in German naming system (B -> H)', () => {
			expect(staffStepToNoteName(4, 'treble', 'german')).toBe('H');
		});

		it('correctly maps bass clef notes', () => {
			// Line 1 in bass clef is G
			expect(staffStepToNoteName(0, 'bass', 'english')).toBe('G');
			// Space 1 is A
			expect(staffStepToNoteName(1, 'bass', 'english')).toBe('A');
			// Line 2 is B
			expect(staffStepToNoteName(2, 'bass', 'english')).toBe('B');
			// Space 2 is C
			expect(staffStepToNoteName(3, 'bass', 'english')).toBe('C');
			// Ledger line 1 above is Middle C
			expect(staffStepToNoteName(10, 'bass', 'english')).toBe('C');
		});

		it('correctly maps roman scale degrees', () => {
			expect(staffStepToNoteName(-2, 'treble', 'degrees-roman')).toBe('I');
			expect(staffStepToNoteName(-1, 'treble', 'degrees-roman')).toBe('II');
			expect(staffStepToNoteName(0, 'treble', 'degrees-roman')).toBe('III');
		});
	});
});

describe('key signatures', () => {
	const flats = (count: number) => ({ accidental: '♭' as const, count });
	const sharps = (count: number) => ({ accidental: '♯' as const, count });

	it('finds the diatonic index of a staff step in both clefs', () => {
		expect(staffStepToDiatonicIndex(0, 'treble')).toBe(2); // E
		expect(staffStepToDiatonicIndex(-2, 'treble')).toBe(0); // C
		expect(staffStepToDiatonicIndex(0, 'bass')).toBe(4); // G
		expect(staffStepToDiatonicIndex(-9, 'treble')).toBe(0); // C two octaves below the staff
	});

	it('applies flats in the order B E A D G C F', () => {
		expect(keyAccidentalFor(6, flats(1))).toBe('♭'); // B
		expect(keyAccidentalFor(2, flats(1))).toBe(''); // E is natural with one flat
		expect(keyAccidentalFor(2, flats(2))).toBe('♭');
		expect(keyAccidentalFor(3, flats(7))).toBe('♭');
	});

	it('applies sharps in the order F C G D A E B', () => {
		expect(keyAccidentalFor(3, sharps(1))).toBe('♯'); // F
		expect(keyAccidentalFor(0, sharps(1))).toBe('');
		expect(keyAccidentalFor(0, sharps(2))).toBe('♯');
	});

	it('leaves notes natural without a key signature', () => {
		expect(keyAccidentalFor(6, undefined)).toBe('');
		expect(keyAccidentalFor(6, { accidental: null, count: 0 })).toBe('');
	});

	it('adds the key accidental to the note name the way note stamps write it', () => {
		// B4 is step 4 in the treble clef
		expect(staffStepToNoteName(4, 'treble', 'solfege-uk', flats(1))).toBe('Сі♭');
		expect(staffStepToNoteName(1, 'treble', 'solfege-uk', sharps(1))).toBe('Фа♯');
		expect(staffStepToNoteName(1, 'treble', 'solfege-uk', flats(1))).toBe('Фа');
	});

	it('places key accidentals at their standard steps in both clefs', () => {
		expect(keySignatureStep('♭', 0, 'treble')).toBe(4); // B4 on the middle line
		expect(keySignatureStep('♭', 1, 'treble')).toBe(7); // E5
		expect(keySignatureStep('♯', 0, 'treble')).toBe(8); // F5 on the top line
		expect(keySignatureStep('♭', 0, 'bass')).toBe(2); // B2
		expect(keySignatureStep('♯', 0, 'bass')).toBe(6); // F3
		expect(keySignatureStep('♯', 7, 'treble')).toBeNull();
	});

	const none = { accidental: null, count: 0 };

	it('gives every staff the key found on most staves', () => {
		expect(unifyKeySignatures([flats(1), none, flats(1)])).toEqual([
			flats(1),
			flats(1),
			flats(1),
		]);
	});

	it('takes the largest count that two staves agree on (a thin second flat is often missed)', () => {
		expect(unifyKeySignatures([flats(2), flats(1), flats(2), flats(1), none])).toEqual(
			Array.from({ length: 5 }, () => flats(2)),
		);
		expect(unifyKeySignatures([flats(3), flats(1), flats(1)])[0]).toEqual(flats(1));
	});

	it('ignores a single accidental found on one staff of many (a note sign, not a key)', () => {
		const keys = [sharps(1), none, none, none, none, none, none, none];
		expect(unifyKeySignatures(keys).every((key) => key.accidental === null)).toBe(true);
	});

	it('leaves a sheet without keys alone', () => {
		expect(unifyKeySignatures([none, none])).toEqual([none, none]);
		expect(unifyKeySignatures([])).toEqual([]);
	});
});
