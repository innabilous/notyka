import { describe, expect, it } from 'vitest';
import {
	SyncSource,
	applySync,
	getSameScopeLabel,
	isSyncTarget,
} from '@/helpers/stamp-sync.helpers';
import { StampItem } from '@/types/editor.types';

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

const noteSource: SyncSource = {
	category: 'notes',
	text: 'До',
	size: 20,
	mainColor: '#f00',
	strokeColor: '#0f0',
};

describe('isSyncTarget', () => {
	it('takes every stamp of the section for the section scope', () => {
		expect(isSyncTarget(stamp({ text: 'Ре' }), noteSource, 'category')).toBe(true);
		expect(isSyncTarget(stamp({ category: 'chords', text: 'Am' }), noteSource, 'category')).toBe(
			false,
		);
	});

	it('takes only the same text for the same scope', () => {
		expect(isSyncTarget(stamp({ text: 'До' }), noteSource, 'same')).toBe(true);
		expect(isSyncTarget(stamp({ text: 'Ре' }), noteSource, 'same')).toBe(false);
	});

	it('matches shapes by shape type for the same scope', () => {
		const source: SyncSource = {
			...noteSource,
			category: 'shapes',
			text: '',
			shapeType: 'circle',
		};
		const circle = stamp({ category: 'shapes', shapeType: 'circle', text: '' });
		const rect = stamp({ category: 'shapes', shapeType: 'rect', text: '' });
		expect(isSyncTarget(circle, source, 'same')).toBe(true);
		expect(isSyncTarget(rect, source, 'same')).toBe(false);
		expect(isSyncTarget(rect, source, 'category')).toBe(true);
	});
});

describe('applySync', () => {
	it('copies only the chosen fields', () => {
		const s = stamp({});
		expect(applySync(s, noteSource, ['stroke'])).toBe(true);
		expect(s.strokeColor).toBe('#0f0');
		expect(s.mainColor).toBe('#000');
		expect(s.size).toBe(10);
	});

	it('copies size, fill and stroke together', () => {
		const s = stamp({});
		applySync(s, noteSource, ['size', 'stroke', 'fill']);
		expect(s).toMatchObject({ size: 20, mainColor: '#f00', strokeColor: '#0f0' });
	});

	it('sets a shape line width with its size', () => {
		const s = stamp({ category: 'shapes', shapeType: 'rect', strokeWidth: 3 });
		applySync(s, noteSource, ['size']);
		expect(s.strokeWidth).toBe(20);
	});

	it('reports no change when the stamp already matches', () => {
		const s = stamp({ size: 20, mainColor: '#f00', strokeColor: '#0f0' });
		expect(applySync(s, noteSource, ['size', 'stroke', 'fill'])).toBe(false);
	});
});

describe('getSameScopeLabel', () => {
	it('names the stamp text or the shape type', () => {
		expect(getSameScopeLabel({ category: 'chords', text: 'A/4' })).toBe('Лише «A/4»');
		expect(getSameScopeLabel({ category: 'shapes', text: '', shapeType: 'circle' })).toBe(
			'Лише кола',
		);
	});
});
