import { useCallback, useRef, useState } from 'react';
import {
	AutoCountChange,
	AutoCountState,
	addSteps,
	advanceAfterPlacement,
	assignTokenToStep,
	clearSelectedStep,
	createAutoCountState,
	normalizeCountPattern,
	removeSteps,
	resetPattern,
	resolveCurrentStep,
	resyncAfterHistory,
	selectStep,
	startAutoCount,
	syncToPlacedStamp,
} from '@/helpers/auto-count.helpers';

/**
 * Auto-count: the pattern, its two cursors and the on/off mode. The transitions are pure functions
 * (`auto-count.helpers.ts`); every action here applies one and returns the text the active stamp
 * should take, or null when it should stay as it is.
 */
export function useAutoCount() {
	const [isAutoCountMode, setIsAutoCountMode] = useState<boolean>(false);
	const [state, setState] = useState<AutoCountState>(createAutoCountState);

	// The latest state for actions that run several times between renders, and for the autosave
	const stateRef = useRef<AutoCountState>(state);
	const patternRef = useRef<readonly string[]>(state.pattern);

	const commit = useCallback((next: AutoCountState) => {
		stateRef.current = next;
		patternRef.current = next.pattern;
		setState(next);
	}, []);

	const commitChange = useCallback(
		(change: AutoCountChange): string | null => {
			commit(change.state);
			return change.text;
		},
		[commit],
	);

	const selectStepAt = useCallback(
		(index: number) => commitChange(selectStep(stateRef.current, index)),
		[commitChange],
	);

	const assignToken = useCallback(
		(token: string) => commitChange(assignTokenToStep(stateRef.current, token)),
		[commitChange],
	);

	const clearStep = useCallback(() => commit(clearSelectedStep(stateRef.current)), [commit]);

	const resetToDefault = useCallback(() => commitChange(resetPattern()), [commitChange]);

	const addPatternSteps = useCallback(() => commit(addSteps(stateRef.current)), [commit]);

	const removePatternSteps = useCallback(() => commit(removeSteps(stateRef.current)), [commit]);

	/** After a stamp was placed in auto mode */
	const advance = useCallback(
		() => commitChange(advanceAfterPlacement(stateRef.current)),
		[commitChange],
	);

	/** Turning the mode on; null when the pattern has no filled step */
	const start = useCallback((): AutoCountChange | null => {
		const change = startAutoCount(stateRef.current);
		if (change) commit(change.state);
		return change;
	}, [commit]);

	/** Opening the count category in auto mode */
	const resolveStep = useCallback(
		() => commitChange(resolveCurrentStep(stateRef.current)),
		[commitChange],
	);

	/** Picking an auto-count stamp on the canvas */
	const syncToStamp = useCallback(
		(placedIndex: number | undefined) =>
			commitChange(syncToPlacedStamp(stateRef.current, placedIndex)),
		[commitChange],
	);

	/** After undo/redo changed the auto-count stamps on the sheet */
	const resyncAfterUndo = useCallback(
		(lastPlacedIndex: number | undefined) =>
			commitChange(resyncAfterHistory(stateRef.current, lastPlacedIndex)),
		[commitChange],
	);

	/** Loading a pattern from saved settings or a project */
	const restorePattern = useCallback(
		(pattern: readonly string[]) => commit(createAutoCountState(normalizeCountPattern(pattern))),
		[commit],
	);

	/** Back to the defaults (settings reset) */
	const resetAll = useCallback(() => {
		commit(createAutoCountState());
		setIsAutoCountMode(false);
	}, [commit]);

	return {
		isAutoCountMode,
		setIsAutoCountMode,
		pattern: state.pattern,
		index: state.index,
		selectedStep: state.selectedStep,
		patternRef,
		selectStepAt,
		assignToken,
		clearStep,
		resetToDefault,
		addPatternSteps,
		removePatternSteps,
		advance,
		start,
		resolveStep,
		syncToStamp,
		resyncAfterUndo,
		restorePattern,
		resetAll,
	};
}
