import { describe, expect, it } from 'vitest';
import {
	convertRecognizedNotesToStamps,
	isUntouchedAutoStamp,
	mergeAutoStamps,
} from '@/helpers/omr-stamps.helpers';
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

describe('auto stamp origin and merge', () => {
	const note = (id: string, x: number, y: number): RecognizedNote => ({
		id,
		x,
		y,
		stampX: x,
		stampY: y,
		noteName: 'До',
		staffStep: 0,
		clef: 'treble',
		staffIndex: 0,
		suggestedSize: 10,
	});

	it('marks new auto stamps with their origin and treats them as untouched', () => {
		const [stamp] = convertRecognizedNotesToStamps([note('a', 10, 20)]);
		expect(stamp?.autoOrigin).toMatchObject({ x: 10, y: 20, text: 'До' });
		expect(stamp && isUntouchedAutoStamp(stamp)).toBe(true);
	});

	it('detects moves, resizes, recolors and renames as edits', () => {
		const [stamp] = convertRecognizedNotesToStamps([note('a', 10, 20)]);
		if (!stamp) throw new Error('no stamp');
		expect(isUntouchedAutoStamp({ ...stamp, x: 11 })).toBe(false);
		expect(isUntouchedAutoStamp({ ...stamp, size: stamp.size + 1 })).toBe(false);
		expect(isUntouchedAutoStamp({ ...stamp, mainColor: '#000000' })).toBe(false);
		expect(isUntouchedAutoStamp({ ...stamp, text: 'Ре' })).toBe(false);
		expect(isUntouchedAutoStamp({ ...stamp, rotation: 15 })).toBe(false);
	});

	it('ignores a naming system switch', () => {
		const [stamp] = convertRecognizedNotesToStamps([note('a', 10, 20)]);
		if (!stamp) throw new Error('no stamp');
		expect(isUntouchedAutoStamp({ ...stamp, text: 'C' })).toBe(true);
	});

	it('never treats manual stamps as auto', () => {
		const manual = {
			id: 'm',
			x: 0,
			y: 0,
			size: 5,
			text: 'До',
			mainColor: '#f00',
			strokeColor: '#000',
		};
		expect(isUntouchedAutoStamp(manual)).toBe(false);
	});

	it('replaces untouched auto stamps and keeps edited and manual notes', () => {
		const [untouched, edited] = convertRecognizedNotesToStamps([
			note('a', 0, 0),
			note('b', 100, 0),
		]);
		if (!untouched || !edited) throw new Error('no stamps');
		const movedEdit = { ...edited, x: 104 };
		const manual = {
			id: 'm',
			x: 300,
			y: 0,
			size: 10,
			text: 'Ре',
			mainColor: '#f00',
			strokeColor: '#000',
		};
		const incoming = convertRecognizedNotesToStamps([
			note('a2', 0, 0),
			note('b2', 100, 0),
			note('m2', 302, 0),
			note('c2', 500, 0),
		]);

		const merge = mergeAutoStamps([untouched, movedEdit, manual], incoming);

		expect([...merge.removeIds]).toEqual([untouched.id]);
		expect(merge.add.map((s) => s.x)).toEqual([0, 500]);
	});

	it('scales the overlap distance by the canvas unit scale', () => {
		const manual = {
			id: 'm',
			x: 0,
			y: 0,
			size: 10,
			text: 'Ре',
			mainColor: '#f00',
			strokeColor: '#000',
		};
		const incoming = convertRecognizedNotesToStamps([note('n', 20, 0)]);
		expect(mergeAutoStamps([manual], incoming, 1).add).toHaveLength(1);
		expect(mergeAutoStamps([manual], incoming, 4).add).toHaveLength(0);
	});

	it('picks only untouched auto stamps to clear when nothing comes in', () => {
		const [untouched, edited] = convertRecognizedNotesToStamps([
			note('a', 0, 0),
			note('b', 100, 0),
		]);
		if (!untouched || !edited) throw new Error('no stamps');
		const manual = {
			id: 'm',
			x: 300,
			y: 0,
			size: 10,
			text: 'Ре',
			mainColor: '#f00',
			strokeColor: '#000',
		};
		const merge = mergeAutoStamps([untouched, { ...edited, size: 3 }, manual], []);
		expect([...merge.removeIds]).toEqual([untouched.id]);
		expect(merge.add).toEqual([]);
	});
});
