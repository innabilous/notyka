import {
	COUNT_PATTERN_STEP,
	DEFAULT_COUNT_PATTERN,
	MAX_COUNT_PATTERN_LENGTH,
	MIN_COUNT_PATTERN_LENGTH,
} from '@/constants/stamps.constants';

/**
 * Index of the first non-empty step of the auto-count pattern, searching from `startIndex` and
 * wrapping around the end. Returns -1 when every step is empty.
 */
export function findNextAutoCountStep(pattern: readonly string[], startIndex: number): number {
	const length = pattern.length;
	for (let offset = 0; offset < length; offset++) {
		const index = (startIndex + offset) % length;
		if (pattern[index]?.trim()) return index;
	}
	return -1;
}

/**
 * State of the auto-count pattern.
 * - `pattern`: the text of every step ('' = a silent step)
 * - `index`: the step whose text the next stamp gets
 * - `selectedStep`: the step highlighted in the editor (the last placed one, or the one being edited)
 */
export interface AutoCountState {
	pattern: readonly string[];
	index: number;
	selectedStep: number;
}

/** A state change and, when the active stamp text has to follow it, the new text */
export interface AutoCountChange {
	state: AutoCountState;
	text: string | null;
}

export function createAutoCountState(
	pattern: readonly string[] = DEFAULT_COUNT_PATTERN,
): AutoCountState {
	return { pattern: [...pattern], index: 0, selectedStep: 0 };
}

/** Brings a saved pattern into the supported length range */
export function normalizeCountPattern(pattern: readonly string[]): string[] {
	const padded = [...pattern];
	while (padded.length < MIN_COUNT_PATTERN_LENGTH) padded.push('');
	return padded.slice(0, MAX_COUNT_PATTERN_LENGTH);
}

function isFilled(text: string | undefined): text is string {
	return text !== undefined && text.trim() !== '';
}

function textOf(state: AutoCountState, index: number): string | null {
	const text = state.pattern[index];
	return isFilled(text) ? text : null;
}

/** Clicking a step selects it and makes it the next one to place */
export function selectStep(state: AutoCountState, index: number): AutoCountChange {
	const next: AutoCountState = { ...state, index, selectedStep: index };
	return { state: next, text: textOf(next, index) };
}

/** Types a token into the selected step and moves on to the following step */
export function assignTokenToStep(state: AutoCountState, token: string): AutoCountChange {
	const pattern = [...state.pattern];
	pattern[state.selectedStep] = token;
	const following = (state.selectedStep + 1) % pattern.length;
	return {
		state: { pattern, index: following, selectedStep: following },
		// The stamp text follows only when the edited step is the one that is about to be placed
		text: state.selectedStep === state.index ? token : null,
	};
}

/** Silences the selected step and moves on to the following one */
export function clearSelectedStep(state: AutoCountState): AutoCountState {
	const pattern = [...state.pattern];
	pattern[state.selectedStep] = '';
	const following = (state.selectedStep + 1) % pattern.length;
	return { pattern, index: following, selectedStep: following };
}

export function resetPattern(): AutoCountChange {
	const next = createAutoCountState();
	return { state: next, text: textOf(next, 0) };
}

export function addSteps(state: AutoCountState): AutoCountState {
	if (state.pattern.length >= MAX_COUNT_PATTERN_LENGTH) return state;
	const pattern = [...state.pattern, ...Array<string>(COUNT_PATTERN_STEP).fill('')];
	return { ...state, pattern };
}

/** Removes the last block of steps and pulls the cursors back inside the shorter pattern */
export function removeSteps(state: AutoCountState): AutoCountState {
	if (state.pattern.length <= MIN_COUNT_PATTERN_LENGTH) return state;
	const pattern = state.pattern.slice(0, state.pattern.length - COUNT_PATTERN_STEP);
	const last = pattern.length - 1;
	return {
		pattern,
		selectedStep: Math.min(state.selectedStep, last),
		index: state.index > last ? 0 : state.index,
	};
}

/** After a stamp is placed: the placed step stays selected and the next filled step is up */
export function advanceAfterPlacement(state: AutoCountState): AutoCountChange {
	const length = state.pattern.length;
	if (length === 0) return { state, text: null };
	const found = findNextAutoCountStep(state.pattern, (state.index + 1) % length);
	// With a single filled step the cursor stays on it
	const index = found === -1 ? state.index : found;
	return {
		state: { ...state, index, selectedStep: state.index },
		text: textOf(state, index),
	};
}

/** Turning auto count on: start from the current step, or the next filled one */
export function startAutoCount(state: AutoCountState): AutoCountChange | null {
	const found = findNextAutoCountStep(state.pattern, state.index);
	if (found === -1) return null;
	const next: AutoCountState = { ...state, index: found, selectedStep: found };
	return { state: next, text: textOf(next, found) };
}

/**
 * The step to use when the count category is opened in auto mode: the current step when it has a
 * text, otherwise the first filled step from the start. Null text means the pattern is empty.
 */
export function resolveCurrentStep(state: AutoCountState): AutoCountChange {
	if (textOf(state, state.index) !== null) return { state, text: textOf(state, state.index) };
	const found = findNextAutoCountStep(state.pattern, 0);
	if (found === -1) return { state, text: null };
	const next: AutoCountState = { ...state, index: found, selectedStep: found };
	return { state: next, text: textOf(next, found) };
}

/**
 * Picking an auto-count stamp on the canvas: the cursor goes to the step after the one that
 * stamp was placed at, and that step is highlighted.
 */
export function syncToPlacedStamp(
	state: AutoCountState,
	placedIndex: number | undefined,
): AutoCountChange {
	const length = state.pattern.length;
	if (length === 0) return { state, text: null };
	const start = placedIndex ?? 0;
	const found = findNextAutoCountStep(state.pattern, (start + 1) % length);
	const index = found === -1 ? start : found;
	const next: AutoCountState = {
		...state,
		index,
		selectedStep: placedIndex !== undefined ? placedIndex : state.selectedStep,
	};
	return { state: next, text: textOf(next, index) };
}

/** The part of a stamp the auto count cares about */
export interface AutoCountStampInfo {
	id: string;
	isAutoCount?: boolean;
	autoCountIndex?: number;
}

export interface AutoCountStampsSummary {
	/** Identifies the set (and order) of auto-count stamps; changes when one is added or removed */
	key: string;
	/** Step of the last auto-count stamp in layer order, if it remembers one */
	lastIndex: number | undefined;
}

export function summarizeAutoCountStamps(
	stamps: readonly AutoCountStampInfo[],
): AutoCountStampsSummary {
	const auto = stamps.filter((stamp) => stamp.isAutoCount);
	return {
		key: auto.map((stamp) => stamp.id).join(','),
		lastIndex: auto[auto.length - 1]?.autoCountIndex,
	};
}

/**
 * After undo/redo changed which auto-count stamps are on the sheet: the cursor goes after the last
 * stamp that is left, as if it had just been placed; with none left it returns to the start.
 */
export function resyncAfterHistory(
	state: AutoCountState,
	lastPlacedIndex: number | undefined,
): AutoCountChange {
	if (lastPlacedIndex !== undefined) return syncToPlacedStamp(state, lastPlacedIndex);
	const found = findNextAutoCountStep(state.pattern, 0);
	const index = found === -1 ? 0 : found;
	const next: AutoCountState = { ...state, index, selectedStep: index };
	return { state: next, text: textOf(next, index) };
}
