import { describe, expect, it } from 'vitest';
import {
	DEFAULT_STAMP_PANEL_STATE,
	applyPatchToStampPanel,
	mergeSavedStampPanel,
	toSavedStampPanel,
	updateChordInStampPanel,
} from '@/helpers/stamp-panel.helpers';

describe('stamp-panel.helpers', () => {
	it('has valid default values', () => {
		expect(DEFAULT_STAMP_PANEL_STATE.selectedNote).toBe('До');
		expect(DEFAULT_STAMP_PANEL_STATE.selectedChordRoot).toBe('A');
		expect(DEFAULT_STAMP_PANEL_STATE.selectedCount).toBe('1');
		expect(DEFAULT_STAMP_PANEL_STATE.customText).toBe('Текст');
	});

	it('merges saved settings', () => {
		const saved = {
			selectedNote: 'Ре',
			selectedAccidental: '♯',
			selectedChordRoot: 'C',
			selectedChordSlash: true,
			selectedCount: '4',
		};
		const merged = mergeSavedStampPanel(DEFAULT_STAMP_PANEL_STATE, saved);

		expect(merged.selectedNote).toBe('Ре');
		expect(merged.selectedAccidental).toBe('♯');
		expect(merged.selectedChordRoot).toBe('C');
		expect(merged.selectedChordSlash).toBe(true);
		expect(merged.selectedCount).toBe('4');
		expect(merged.customText).toBe('Текст');
	});

	it('applies selection patch to panel state', () => {
		const patch = {
			stampCategory: 'notes' as const,
			colorCategory: 'notes' as const,
			size: 24,
			main: '#fff',
			stroke: '#000',
			text: 'Мі♭',
			note: { note: 'Мі', accidental: '♭' },
			count: '2',
			custom: 'test',
			customText: 'Custom Text',
			chord: {
				root: 'G',
				accidental: '',
				modifier: 'm7',
				hasSlash: true,
				bassRoot: 'B',
				bassAccidental: '',
			},
		};

		const next = applyPatchToStampPanel(DEFAULT_STAMP_PANEL_STATE, patch);

		expect(next.selectedNote).toBe('Мі');
		expect(next.selectedAccidental).toBe('♭');
		expect(next.selectedCount).toBe('2');
		expect(next.selectedCustom).toBe('test');
		expect(next.customText).toBe('Custom Text');
		expect(next.selectedChordRoot).toBe('G');
		expect(next.selectedChordModifier).toBe('m7');
		expect(next.selectedChordSlash).toBe(true);
		expect(next.selectedChordBassRoot).toBe('B');
	});

	it('updates chord partially', () => {
		const updated = updateChordInStampPanel(DEFAULT_STAMP_PANEL_STATE, {
			root: 'D',
			modifier: 'sus4',
		});

		expect(updated.selectedChordRoot).toBe('D');
		expect(updated.selectedChordModifier).toBe('sus4');
		expect(updated.selectedChordSlash).toBe(false);
	});

	it('serializes to saved settings', () => {
		const saved = toSavedStampPanel(DEFAULT_STAMP_PANEL_STATE);
		expect(saved.selectedNote).toBe('До');
		expect(saved.selectedChordRoot).toBe('A');
		expect(saved.customText).toBe('Текст');
	});
});
