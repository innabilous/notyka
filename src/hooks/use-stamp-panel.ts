import { useCallback, useState } from 'react';
import { ChordParts } from '@/helpers/chord.helpers';
import { StampSelectionPatch } from '@/helpers/stamp-selection.helpers';
import {
	DEFAULT_STAMP_PANEL_STATE,
	SavedStampPanelSettings,
	StampPanelState,
	applyPatchToStampPanel,
	mergeSavedStampPanel,
	updateChordInStampPanel,
} from '@/helpers/stamp-panel.helpers';

export function useStampPanel() {
	const [values, setValues] = useState<StampPanelState>(DEFAULT_STAMP_PANEL_STATE);

	const selectNote = useCallback((note: string) => {
		setValues((prev) => ({ ...prev, selectedNote: note }));
	}, []);

	const selectAccidental = useCallback((accidental: string) => {
		setValues((prev) => ({ ...prev, selectedAccidental: accidental }));
	}, []);

	const updateChord = useCallback((changes: Partial<ChordParts>) => {
		setValues((prev) => updateChordInStampPanel(prev, changes));
	}, []);

	const selectCount = useCallback((count: string) => {
		setValues((prev) => ({ ...prev, selectedCount: count }));
	}, []);

	const selectCustom = useCallback((custom: string) => {
		setValues((prev) => ({ ...prev, selectedCustom: custom }));
	}, []);

	const setCustomText = useCallback((text: string) => {
		setValues((prev) => ({ ...prev, customText: text }));
	}, []);

	const applyPatch = useCallback((patch: StampSelectionPatch) => {
		setValues((prev) => applyPatchToStampPanel(prev, patch));
	}, []);

	const restore = useCallback((saved: SavedStampPanelSettings) => {
		setValues((prev) => mergeSavedStampPanel(prev, saved));
	}, []);

	const reset = useCallback(() => {
		setValues(DEFAULT_STAMP_PANEL_STATE);
	}, []);

	return {
		values,
		selectNote,
		selectAccidental,
		updateChord,
		selectCount,
		selectCustom,
		setCustomText,
		applyPatch,
		restore,
		reset,
	};
}
