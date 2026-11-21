import { describe, expect, it } from 'vitest';
import { convertRecognizedNotesToStamps } from '@/helpers/omr-stamps.helpers';
import { RecognizedNote } from '@/services/omr/omr.types';

describe('omr-stamps.helpers', () => {
	const mockNotes: RecognizedNote[] = [
		{
			id: 'n1',
			x: 100,
			y: 80,
			stampX: 100,
			stampY: 96,
			noteName: 'До',
			staffStep: -2,
			clef: 'treble',
			staffIndex: 0,
			suggestedSize: 14,
		},
		{
			id: 'n2',
			x: 150,
			y: 70,
			stampX: 150,
			stampY: 86,
			noteName: 'Мі',
			staffStep: 0,
			clef: 'treble',
			staffIndex: 0,
			suggestedSize: 14,
		},
	];

	it('converts recognized notes into valid canvas StampItems', () => {
		const stamps = convertRecognizedNotesToStamps(mockNotes, {
			categoryColors: {
				notes: { main: '#3b82f6', stroke: '#1e40af' },
			},
			badgeMode: true,
		});

		expect(stamps).toHaveLength(2);
		expect(stamps[0]?.text).toBe('До');
		expect(stamps[0]?.x).toBe(100);
		expect(stamps[0]?.y).toBe(96);
		expect(stamps[0]?.mainColor).toBe('#3b82f6');
		expect(stamps[0]?.strokeColor).toBe('#1e40af');
		expect(stamps[0]?.category).toBe('notes');
		expect(stamps[0]?.badgeMode).toBe(true);

		expect(stamps[1]?.text).toBe('Мі');
		expect(stamps[1]?.x).toBe(150);
		expect(stamps[1]?.y).toBe(86);
	});

	it('uses fallback colors and properties when options are omitted', () => {
		const stamps = convertRecognizedNotesToStamps(mockNotes);
		expect(stamps[0]?.mainColor).toBe('#ef4444');
		expect(stamps[0]?.strokeColor).toBe('transparent');
		expect(stamps[0]?.badgeMode).toBe(false);
	});
});

describe('convertRecognizedNotesToStamps: size', () => {
	const note: RecognizedNote = {
		id: 'n',
		x: 0,
		y: 0,
		stampX: 0,
		stampY: 0,
		noteName: 'До',
		staffStep: -2,
		clef: 'treble',
		staffIndex: 0,
		suggestedSize: 8,
	};

	it('keeps the pixel size when the unit scale is 1 or missing', () => {
		expect(convertRecognizedNotesToStamps([note])[0]?.size).toBe(8);
		expect(convertRecognizedNotesToStamps([note], { unitScale: 1 })[0]?.size).toBe(8);
	});

	it('divides the pixel size by the unit scale, so the font matches the notehead', () => {
		// font = size * 2 * U = 2 * 2 * 4 = 16 px, close to 2 * 8 px
		expect(convertRecognizedNotesToStamps([note], { unitScale: 4 })[0]?.size).toBe(2);
	});

	it('never goes below 1 and ignores a broken scale', () => {
		expect(convertRecognizedNotesToStamps([note], { unitScale: 100 })[0]?.size).toBe(1);
		expect(convertRecognizedNotesToStamps([note], { unitScale: 0 })[0]?.size).toBe(8);
	});

	it('prefers an explicit size', () => {
		expect(convertRecognizedNotesToStamps([note], { unitScale: 4, customSize: 5 })[0]?.size).toBe(
			5,
		);
	});
});
