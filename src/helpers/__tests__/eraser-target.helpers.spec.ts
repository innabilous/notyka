import { describe, expect, it } from 'vitest';
import {
	EraserTarget,
	erasesPencil,
	erasesStamp,
	isPointOnStroke,
} from '@/helpers/eraser-target.helpers';
import { StampItem, StrokeItem } from '@/types/editor.types';

function stamp(overrides: Partial<StampItem>): StampItem {
	return {
		id: 'st',
		x: 0,
		y: 0,
		size: 10,
		text: 'До',
		category: 'notes',
		mainColor: '#000',
		strokeColor: '#fff',
		...overrides,
	};
}

const noteDo: EraserTarget = { kind: 'stamp', stamp: stamp({ text: 'До' }) };
const pencil: EraserTarget = { kind: 'pencil' };

describe('eraser-target.helpers', () => {
	it('wipes everything in the «all» mode, even before anything is touched', () => {
		expect(erasesPencil('all', null)).toBe(true);
		expect(erasesStamp(stamp({ category: 'chords', text: 'Am' }), 'all', null)).toBe(true);
	});

	it('wipes nothing until the first item is touched', () => {
		expect(erasesPencil('category', null)).toBe(false);
		expect(erasesStamp(stamp({}), 'category', null)).toBe(false);
	});

	it('keeps to the section of the first stamp in the «category» mode', () => {
		expect(erasesStamp(stamp({ text: 'Ре' }), 'category', noteDo)).toBe(true);
		expect(erasesStamp(stamp({ category: 'chords', text: 'Am' }), 'category', noteDo)).toBe(
			false,
		);
		expect(erasesPencil('category', noteDo)).toBe(false);
	});

	it('keeps to the same sign in the «same» mode', () => {
		expect(erasesStamp(stamp({ text: 'До' }), 'same', noteDo)).toBe(true);
		expect(erasesStamp(stamp({ text: 'Ре' }), 'same', noteDo)).toBe(false);
	});

	it('keeps to pencil lines when a line was touched first', () => {
		expect(erasesPencil('category', pencil)).toBe(true);
		expect(erasesPencil('same', pencil)).toBe(true);
		expect(erasesStamp(stamp({}), 'category', pencil)).toBe(false);
	});

	it('finds a pencil line under the eraser', () => {
		const line: StrokeItem = {
			id: 's',
			kind: 'pencil',
			color: '#000',
			width: 4,
			points: [0, 0, 100, 0],
			seq: 1,
		};
		expect(isPointOnStroke({ x: 50, y: 5 }, line, 8)).toBe(true);
		expect(isPointOnStroke({ x: 50, y: 20 }, line, 8)).toBe(false);
		expect(isPointOnStroke({ x: 50, y: 0 }, { ...line, kind: 'eraser' }, 8)).toBe(false);
	});
});
