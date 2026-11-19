import { describe, expect, it } from 'vitest';
import { deriveSelectionFromStamp } from '@/helpers/stamp-selection.helpers';
import { StampItem } from '@/types/editor.types';

function stamp(overrides: Partial<StampItem>): StampItem {
	return {
		id: 'st',
		x: 0,
		y: 0,
		size: 20,
		text: '',
		mainColor: '#111111',
		strokeColor: '#222222',
		...overrides,
	};
}

describe('deriveSelectionFromStamp: common fields', () => {
	it('copies size, colors and text of the stamp', () => {
		const patch = deriveSelectionFromStamp(stamp({ category: 'notes', text: 'До', size: 33 }));
		expect(patch).toMatchObject({
			size: 33,
			main: '#111111',
			stroke: '#222222',
			text: 'До',
			stampCategory: 'notes',
			colorCategory: 'notes',
		});
	});

	it('leaves the other panels alone', () => {
		const patch = deriveSelectionFromStamp(stamp({ category: 'notes', text: 'До' }));
		expect(patch.count).toBeUndefined();
		expect(patch.chord).toBeUndefined();
		expect(patch.shape).toBeUndefined();
		expect(patch.autoCount).toBeUndefined();
	});
});

describe('deriveSelectionFromStamp: notes', () => {
	it('reads a plain note', () => {
		expect(deriveSelectionFromStamp(stamp({ category: 'notes', text: 'Мі' })).note).toEqual({
			note: 'Мі',
			accidental: '',
		});
	});

	it('splits a note and its accidental', () => {
		expect(deriveSelectionFromStamp(stamp({ category: 'notes', text: 'Фа♯' })).note).toEqual({
			note: 'Фа',
			accidental: '♯',
		});
		expect(deriveSelectionFromStamp(stamp({ category: 'notes', text: 'Сі♭' })).note).toEqual({
			note: 'Сі',
			accidental: '♭',
		});
	});

	it('leaves the note panel alone for text that is not a note', () => {
		expect(
			deriveSelectionFromStamp(stamp({ category: 'notes', text: 'Доба' })).note,
		).toBeUndefined();
	});

	it('maps note to active note naming system when provided', () => {
		expect(
			deriveSelectionFromStamp(stamp({ category: 'notes', text: 'До♯' }), 'english').note,
		).toEqual({ note: 'C', accidental: '♯' });

		expect(
			deriveSelectionFromStamp(stamp({ category: 'notes', text: 'Сі' }), 'german').note,
		).toEqual({ note: 'H', accidental: '' });

		expect(
			deriveSelectionFromStamp(stamp({ category: 'notes', text: 'C#' }), 'solfege-it').note,
		).toEqual({ note: 'Do', accidental: '#' });

		expect(
			deriveSelectionFromStamp(stamp({ category: 'notes', text: 'Мі' }), 'degrees').note,
		).toEqual({ note: '3', accidental: '' });

		expect(
			deriveSelectionFromStamp(stamp({ category: 'notes', text: 'Мі' }), 'degrees-roman').note,
		).toEqual({ note: 'III', accidental: '' });
	});
});

describe('deriveSelectionFromStamp: counts, custom and free text', () => {
	it('selects a count item', () => {
		expect(deriveSelectionFromStamp(stamp({ category: 'count', text: '3' })).count).toBe('3');
	});

	it('ignores a count text the panel does not have', () => {
		expect(
			deriveSelectionFromStamp(stamp({ category: 'count', text: 'xyz' })).count,
		).toBeUndefined();
	});

	it('selects a custom stamp by its text', () => {
		expect(deriveSelectionFromStamp(stamp({ category: 'custom', text: 'Рефрен' })).custom).toBe(
			'Рефрен',
		);
	});

	it('sets the free text field', () => {
		expect(deriveSelectionFromStamp(stamp({ category: 'text', text: 'Куплет' })).customText).toBe(
			'Куплет',
		);
	});
});

describe('deriveSelectionFromStamp: chords', () => {
	it('restores every part of the chord panel', () => {
		const patch = deriveSelectionFromStamp(stamp({ category: 'chords', text: 'Dm/F#' }));
		expect(patch.chord).toMatchObject({
			root: 'D',
			modifier: 'm',
			hasSlash: true,
			bassRoot: 'F',
		});
	});

	it('leaves the chord panel alone for text it cannot produce', () => {
		expect(
			deriveSelectionFromStamp(stamp({ category: 'chords', text: 'не акорд' })).chord,
		).toBeUndefined();
	});
});

describe('deriveSelectionFromStamp: shapes', () => {
	it('reads the shape type, width and colors', () => {
		const patch = deriveSelectionFromStamp(
			stamp({
				shapeType: 'circle',
				strokeWidth: 5,
				mainColor: '#abcdef',
				strokeColor: '#fedcba',
			}),
		);
		expect(patch.stampCategory).toBe('shapes');
		expect(patch.shape).toEqual({ type: 'circle', size: 5, main: '#abcdef', stroke: '#fedcba' });
	});

	it('falls back to the stamp size, then to the default size', () => {
		expect(deriveSelectionFromStamp(stamp({ shapeType: 'rect', size: 7 })).shape?.size).toBe(7);
		expect(deriveSelectionFromStamp(stamp({ shapeType: 'rect', size: 0 })).shape?.size).toBe(2);
	});

	it('falls back to a transparent fill and the accent outline', () => {
		const patch = deriveSelectionFromStamp(
			stamp({ shapeType: 'arrow', mainColor: '', strokeColor: '' }),
		);
		expect(patch.shape).toMatchObject({ main: 'transparent', stroke: '#ef4444' });
	});

	it('does not touch the shape panel for a non-shape stamp', () => {
		expect(
			deriveSelectionFromStamp(stamp({ category: 'notes', text: 'До' })).shape,
		).toBeUndefined();
	});
});

describe('deriveSelectionFromStamp: auto count', () => {
	it('opens the count panel and reports the step', () => {
		const patch = deriveSelectionFromStamp(
			stamp({ isAutoCount: true, autoCountIndex: 4, text: '2' }),
		);
		expect(patch.stampCategory).toBe('count');
		expect(patch.autoCount).toEqual({ index: 4 });
	});

	it('reports a missing step as undefined', () => {
		const patch = deriveSelectionFromStamp(stamp({ isAutoCount: true, text: '1' }));
		expect(patch.autoCount).toEqual({ index: undefined });
	});

	it('keeps the stamp own category for the colors', () => {
		const patch = deriveSelectionFromStamp(
			stamp({ isAutoCount: true, category: 'custom', text: 'x' }),
		);
		expect(patch.stampCategory).toBe('count');
		expect(patch.colorCategory).toBe('custom');
	});
});
