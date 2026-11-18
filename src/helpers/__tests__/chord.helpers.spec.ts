import {
	CHORD_ACCIDENTALS,
	CHORD_EXTENSIONS,
	CHORD_QUALITIES,
	CHORD_ROOTS,
} from '@/constants/stamps.constants';
import { describe, expect, it } from 'vitest';
import {
	buildChordFromParts,
	buildChordText,
	getNextChordRoot,
	parseChordText,
	toggleChordPart,
} from '@/helpers/chord.helpers';

describe('chord.helpers', () => {
	it('builds standard chord without slash', () => {
		expect(buildChordText('C', '#', 'm7', false, '', '')).toBe('C#m7');
		expect(buildChordText('A', '', 'm', false, 'E', '')).toBe('Am');
	});

	it('builds slash chord with bass note and accidental', () => {
		expect(buildChordText('G', '', '', true, 'B', '')).toBe('G/B');
		expect(buildChordText('D', '', 'm', true, 'F', '#')).toBe('Dm/F#');
	});

	it('handles slash mode without bass note gracefully', () => {
		expect(buildChordText('G', '', '', true, '', '')).toBe('G');
	});

	it('builds a chord from named parts', () => {
		expect(
			buildChordFromParts({
				root: 'D',
				accidental: '',
				modifier: 'm',
				hasSlash: true,
				bassRoot: 'F',
				bassAccidental: '#',
			}),
		).toBe('Dm/F#');
		expect(
			buildChordFromParts({
				root: 'C',
				accidental: '',
				modifier: '',
				hasSlash: false,
				bassRoot: 'E',
				bassAccidental: '',
			}),
		).toBe('C');
	});

	it('toggles a part off when the same value is clicked again', () => {
		expect(toggleChordPart('m7', 'm7')).toBe('');
		expect(toggleChordPart('m', 'm7')).toBe('m7');
		expect(toggleChordPart('', '#')).toBe('#');
	});

	it('keeps a bare root selected but clears it when a modifier is set', () => {
		expect(getNextChordRoot('C', 'C', '')).toBe('C');
		expect(getNextChordRoot('C', 'C', 'm')).toBe('');
		expect(getNextChordRoot('C', 'D', 'm')).toBe('D');
		expect(getNextChordRoot('', 'A', '')).toBe('A');
	});

	describe('parseChordText', () => {
		it('parses a plain chord, an accidental and a modifier', () => {
			expect(parseChordText('C')).toEqual({
				root: 'C',
				accidental: '',
				modifier: '',
				hasSlash: false,
				bassRoot: '',
				bassAccidental: '',
			});
			expect(parseChordText('F#m7')).toMatchObject({
				root: 'F',
				accidental: '#',
				modifier: 'm7',
			});
			expect(parseChordText('Bbmaj7')).toMatchObject({
				root: 'B',
				accidental: 'b',
				modifier: 'maj7',
			});
			expect(parseChordText('Aadd9')).toMatchObject({
				root: 'A',
				accidental: '',
				modifier: 'add9',
			});
		});

		it('parses a slash chord with a bass note and its accidental', () => {
			expect(parseChordText('Dm/F#')).toEqual({
				root: 'D',
				accidental: '',
				modifier: 'm',
				hasSlash: true,
				bassRoot: 'F',
				bassAccidental: '#',
			});
			expect(parseChordText('G/B')).toMatchObject({
				hasSlash: true,
				bassRoot: 'B',
				bassAccidental: '',
			});
		});

		it('returns null for text the chord panel cannot produce', () => {
			expect(parseChordText('')).toBeNull();
			expect(parseChordText('Привіт')).toBeNull();
			expect(parseChordText('H')).toBeNull();
			expect(parseChordText('Cxyz')).toBeNull();
			expect(parseChordText('C/')).toBeNull();
			expect(parseChordText('C/X')).toBeNull();
			expect(parseChordText('C/E/G')).toBeNull();
			expect(parseChordText('C/Em')).toBeNull();
			expect(parseChordText('c')).toBeNull();
		});

		it('is the inverse of buildChordText for every chord the panel can build', () => {
			const modifiers = ['', ...CHORD_QUALITIES, ...CHORD_EXTENSIONS];
			let checked = 0;
			for (const root of CHORD_ROOTS) {
				for (const accidental of ['', ...CHORD_ACCIDENTALS]) {
					for (const modifier of modifiers) {
						const plain = buildChordText(root, accidental, modifier, false, '', '');
						expect(parseChordText(plain)).toEqual({
							root,
							accidental,
							modifier,
							hasSlash: false,
							bassRoot: '',
							bassAccidental: '',
						});
						for (const bassRoot of CHORD_ROOTS) {
							for (const bassAccidental of ['', ...CHORD_ACCIDENTALS]) {
								const text = buildChordText(
									root,
									accidental,
									modifier,
									true,
									bassRoot,
									bassAccidental,
								);
								expect(parseChordText(text)).toEqual({
									root,
									accidental,
									modifier,
									hasSlash: true,
									bassRoot,
									bassAccidental,
								});
								checked++;
							}
						}
					}
				}
			}
			expect(checked).toBeGreaterThan(1000);
		});
	});
});
