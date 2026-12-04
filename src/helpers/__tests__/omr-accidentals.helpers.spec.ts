import { describe, expect, it } from 'vitest';
import { resolveBarAccidentals } from '@/helpers/omr-accidentals.helpers';

const head = (x: number, staffStep: number) => ({ x, staffStep });
const noTies = () => false;
const allTied = () => true;

describe('resolveBarAccidentals', () => {
	it('keeps a sign on its own note', () => {
		const sharp = head(100, 3);
		const result = resolveBarAccidentals([sharp], new Map([[sharp, '♯']]), [], noTies, 5);
		expect(result.get(sharp)).toBe('♯');
	});

	it('holds a sign for the same step until the end of the bar', () => {
		const first = head(100, 3);
		const again = head(140, 3);
		const nextBar = head(220, 3);
		const result = resolveBarAccidentals(
			[first, again, nextBar],
			new Map([[first, '♯']]),
			[200],
			noTies,
			5,
		);
		expect(result.get(again)).toBe('♯');
		expect(result.has(nextBar)).toBe(false);
	});

	it('does not touch other steps or notes before the sign', () => {
		const before = head(80, 3);
		const sign = head(100, 3);
		const other = head(120, 4);
		const result = resolveBarAccidentals(
			[before, sign, other],
			new Map([[sign, '♯']]),
			[],
			noTies,
			5,
		);
		expect(result.has(before)).toBe(false);
		expect(result.has(other)).toBe(false);
	});

	it('lets a later sign in the bar replace the earlier one (a natural cancels)', () => {
		const sharp = head(100, 3);
		const natural = head(130, 3);
		const after = head(160, 3);
		const result = resolveBarAccidentals(
			[sharp, natural, after],
			new Map([
				[sharp, '♯'],
				[natural, ''],
			]),
			[],
			noTies,
			5,
		);
		expect(result.get(after)).toBe('');
	});

	it('carries a sign over the bar line through a tie, to the tied note only', () => {
		const sharp = head(100, 3);
		const tied = head(220, 3);
		const later = head(260, 3);
		const result = resolveBarAccidentals(
			[sharp, tied, later],
			new Map([[sharp, '♯']]),
			[200],
			allTied,
			5,
		);
		expect(result.get(tied)).toBe('♯');
		expect(result.has(later)).toBe(false);
	});

	it('carries the sign of a tied chord note to the same step of the next chord', () => {
		// Chord E + G sharp, tied into the next bar
		const g = head(100, 3);
		const e = head(101, 1);
		const g2 = head(220, 3);
		const e2 = head(221, 1);
		const result = resolveBarAccidentals([g, e, g2, e2], new Map([[g, '♯']]), [200], allTied, 5);
		expect(result.get(g2)).toBe('♯');
		expect(result.has(e2)).toBe(false);
	});

	it('does not carry a sign over the bar line without a tie', () => {
		const sharp = head(100, 3);
		const next = head(220, 3);
		const result = resolveBarAccidentals(
			[sharp, next],
			new Map([[sharp, '♯']]),
			[200],
			noTies,
			5,
		);
		expect(result.has(next)).toBe(false);
	});

	it('lets a sign written in the new bar win over a tie', () => {
		const sharp = head(100, 3);
		const flat = head(220, 3);
		const result = resolveBarAccidentals(
			[sharp, flat],
			new Map([
				[sharp, '♯'],
				[flat, '♭'],
			]),
			[200],
			allTied,
			5,
		);
		expect(result.get(flat)).toBe('♭');
	});
});
