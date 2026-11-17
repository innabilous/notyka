import { describe, expect, it } from 'vitest';
import {
	buildChordFromParts,
	buildChordText,
	getNextChordRoot,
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
});
