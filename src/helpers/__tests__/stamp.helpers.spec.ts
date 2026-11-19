import { describe, expect, it } from 'vitest';
import { getStampCategory, getStampFont } from '@/helpers/stamp.helpers';
import { StampItem } from '@/types/editor.types';

function stamp(overrides: Partial<StampItem>): StampItem {
	return {
		id: 'st',
		x: 0,
		y: 0,
		size: 20,
		text: '',
		mainColor: '#000',
		strokeColor: '#fff',
		...overrides,
	};
}

describe('getStampCategory', () => {
	it('prefers the explicit category over text based detection', () => {
		expect(getStampCategory(stamp({ category: 'text', text: 'До' }))).toBe('text');
		expect(getStampCategory(stamp({ category: 'custom', text: '1' }))).toBe('custom');
	});

	it('detects shapes, drawings and auto count by flags', () => {
		expect(getStampCategory(stamp({ shapeType: 'rect' }))).toBe('shapes');
		expect(getStampCategory(stamp({ isDrawing: true }))).toBe('draw');
		expect(getStampCategory(stamp({ isAutoCount: true, text: 'Am' }))).toBe('count');
	});

	it('detects notes by prefix', () => {
		expect(getStampCategory(stamp({ text: 'До♯' }))).toBe('notes');
		expect(getStampCategory(stamp({ text: 'Соль' }))).toBe('notes');
	});

	it('detects count items by exact match', () => {
		expect(getStampCategory(stamp({ text: 'та' }))).toBe('count');
		expect(getStampCategory(stamp({ text: ' 3 ' }))).toBe('count');
	});

	it('detects chords by latin root prefix', () => {
		expect(getStampCategory(stamp({ text: 'Am' }))).toBe('chords');
		expect(getStampCategory(stamp({ text: 'C#maj7/G' }))).toBe('chords');
	});

	it('detects clefs, rests, meter, and barmarks', () => {
		expect(getStampCategory(stamp({ text: '𝄞' }))).toBe('clefs');
		expect(getStampCategory(stamp({ text: '𝄢' }))).toBe('clefs');
		expect(getStampCategory(stamp({ text: '𝄽' }))).toBe('rests');
		expect(getStampCategory(stamp({ text: '4/4' }))).toBe('meter');
		expect(getStampCategory(stamp({ text: '𝄆' }))).toBe('barmarks');
		expect(getStampCategory(stamp({ text: 'mf' }))).toBe('barmarks');
	});

	it('falls back to custom for everything else', () => {
		expect(getStampCategory(stamp({ text: 'rit.' }))).toBe('custom');
		expect(getStampCategory(stamp({ text: '' }))).toBe('custom');
	});
});

describe('getStampFont', () => {
	it('uses twice the size multiplied by the unit scale', () => {
		expect(getStampFont(20, 1.5)).toContain('60px');
		expect(getStampFont(10, 2)).toContain('40px');
		expect(getStampFont(10, 2).startsWith('bold ')).toBe(true);
	});
});
