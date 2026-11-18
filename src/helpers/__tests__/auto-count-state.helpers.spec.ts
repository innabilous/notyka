import { describe, expect, it } from 'vitest';
import {
	COUNT_PATTERN_STEP,
	DEFAULT_COUNT_PATTERN,
	MAX_COUNT_PATTERN_LENGTH,
	MIN_COUNT_PATTERN_LENGTH,
} from '@/constants/stamps.constants';
import {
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
	selectStep,
	startAutoCount,
	syncToPlacedStamp,
} from '@/helpers/auto-count.helpers';

function state(pattern: string[], index = 0, selectedStep = 0): AutoCountState {
	return { pattern, index, selectedStep };
}

describe('createAutoCountState / resetPattern', () => {
	it('starts on the default pattern at the first step', () => {
		const initial = createAutoCountState();
		expect(initial.pattern).toEqual([...DEFAULT_COUNT_PATTERN]);
		expect(initial).toMatchObject({ index: 0, selectedStep: 0 });
	});

	it('copies the pattern so the shared default is never mutated', () => {
		const initial = createAutoCountState();
		const mutable = [...initial.pattern];
		mutable[0] = 'x';
		expect(DEFAULT_COUNT_PATTERN[0]).toBe('1');
	});

	it('reset returns the defaults and the text of the first step', () => {
		expect(resetPattern()).toEqual({ state: createAutoCountState(), text: '1' });
	});
});

describe('normalizeCountPattern', () => {
	it('pads a short pattern with silent steps up to the minimum', () => {
		const result = normalizeCountPattern(['1', '2']);
		expect(result).toHaveLength(MIN_COUNT_PATTERN_LENGTH);
		expect(result.slice(0, 3)).toEqual(['1', '2', '']);
	});

	it('cuts a long pattern to the maximum', () => {
		const result = normalizeCountPattern(Array<string>(MAX_COUNT_PATTERN_LENGTH + 10).fill('x'));
		expect(result).toHaveLength(MAX_COUNT_PATTERN_LENGTH);
	});

	it('keeps a pattern that is already in range', () => {
		const pattern = Array<string>(32).fill('a');
		expect(normalizeCountPattern(pattern)).toEqual(pattern);
	});
});

describe('selectStep', () => {
	it('moves both cursors and returns the step text', () => {
		const result = selectStep(state(['1', '', '2']), 2);
		expect(result.state).toMatchObject({ index: 2, selectedStep: 2 });
		expect(result.text).toBe('2');
	});

	it('returns no text for a silent step', () => {
		expect(selectStep(state(['1', '', '2']), 1).text).toBeNull();
	});
});

describe('assignTokenToStep', () => {
	it('writes the token and moves both cursors to the next step', () => {
		const result = assignTokenToStep(state(['1', '', ''], 0, 0), 'та');
		expect(result.state.pattern).toEqual(['та', '', '']);
		expect(result.state).toMatchObject({ index: 1, selectedStep: 1 });
	});

	it('updates the stamp text only when the edited step is the one about to be placed', () => {
		expect(assignTokenToStep(state(['1', '', ''], 0, 0), 'та').text).toBe('та');
		expect(assignTokenToStep(state(['1', '', ''], 2, 0), 'та').text).toBeNull();
	});

	it('wraps from the last step to the first', () => {
		const result = assignTokenToStep(state(['1', '2', ''], 2, 2), 'і');
		expect(result.state).toMatchObject({ index: 0, selectedStep: 0 });
	});

	it('does not mutate the previous pattern', () => {
		const pattern = ['1', '', ''];
		assignTokenToStep(state(pattern), 'x');
		expect(pattern).toEqual(['1', '', '']);
	});
});

describe('clearSelectedStep', () => {
	it('silences the step and moves on', () => {
		const result = clearSelectedStep(state(['1', '2', '3'], 1, 1));
		expect(result.pattern).toEqual(['1', '', '3']);
		expect(result).toMatchObject({ index: 2, selectedStep: 2 });
	});

	it('wraps around', () => {
		expect(clearSelectedStep(state(['1', '2'], 1, 1))).toMatchObject({
			index: 0,
			selectedStep: 0,
		});
	});
});

describe('addSteps / removeSteps', () => {
	const sixteen = Array<string>(16).fill('');

	it('adds one block of silent steps', () => {
		const result = addSteps(state([...sixteen]));
		expect(result.pattern).toHaveLength(16 + COUNT_PATTERN_STEP);
		expect(result.pattern.slice(16).every((step) => step === '')).toBe(true);
	});

	it('stops adding at the maximum', () => {
		const full = state(Array<string>(MAX_COUNT_PATTERN_LENGTH).fill(''));
		expect(addSteps(full)).toBe(full);
	});

	it('removes the last block', () => {
		const result = removeSteps(state(Array<string>(32).fill('')));
		expect(result.pattern).toHaveLength(32 - COUNT_PATTERN_STEP);
	});

	it('never goes below the minimum and leaves the cursors alone then', () => {
		const minimal = state([...sixteen], 5, 7);
		expect(removeSteps(minimal)).toBe(minimal);
	});

	it('pulls cursors that pointed into the removed block back inside', () => {
		const result = removeSteps(state(Array<string>(32).fill(''), 20, 25));
		expect(result.selectedStep).toBe(15);
		expect(result.index).toBe(0);
	});

	it('keeps cursors that are still inside', () => {
		const result = removeSteps(state(Array<string>(32).fill(''), 3, 4));
		expect(result).toMatchObject({ index: 3, selectedStep: 4 });
	});
});

describe('advanceAfterPlacement', () => {
	it('moves to the next filled step and highlights the one just placed', () => {
		const result = advanceAfterPlacement(state(['1', '', '', '2'], 0, 0));
		expect(result.state).toMatchObject({ index: 3, selectedStep: 0 });
		expect(result.text).toBe('2');
	});

	it('wraps around the end of the pattern', () => {
		const result = advanceAfterPlacement(state(['1', '', '2'], 2, 2));
		expect(result.state).toMatchObject({ index: 0, selectedStep: 2 });
		expect(result.text).toBe('1');
	});

	it('stays on the only filled step', () => {
		const result = advanceAfterPlacement(state(['', '1', ''], 1, 1));
		expect(result.state).toMatchObject({ index: 1, selectedStep: 1 });
		expect(result.text).toBe('1');
	});

	it('does nothing for an empty pattern', () => {
		const empty = state([]);
		expect(advanceAfterPlacement(empty)).toEqual({ state: empty, text: null });
	});

	it('gives no text when every step is silent', () => {
		expect(advanceAfterPlacement(state(['', '', ''], 0, 0)).text).toBeNull();
	});
});

describe('startAutoCount', () => {
	it('uses the current step when it is filled', () => {
		const result = startAutoCount(state(['1', '', '2'], 0, 0));
		expect(result?.state).toMatchObject({ index: 0, selectedStep: 0 });
		expect(result?.text).toBe('1');
	});

	it('skips silent steps, wrapping around', () => {
		const result = startAutoCount(state(['1', '', ''], 1, 1));
		expect(result?.state).toMatchObject({ index: 0, selectedStep: 0 });
		expect(result?.text).toBe('1');
	});

	it('returns null for an empty pattern', () => {
		expect(startAutoCount(state(['', ' ', '']))).toBeNull();
	});
});

describe('resolveCurrentStep', () => {
	it('keeps the current step when it has a text', () => {
		const initial = state(['1', '', '2'], 2, 0);
		expect(resolveCurrentStep(initial)).toEqual({ state: initial, text: '2' });
	});

	it('falls back to the first filled step from the start when the current one is silent', () => {
		const result = resolveCurrentStep(state(['', '', 'x', 'y'], 1, 1));
		expect(result.state).toMatchObject({ index: 2, selectedStep: 2 });
		expect(result.text).toBe('x');
	});

	it('reports an empty pattern with no text', () => {
		const empty = state(['', ''], 0, 0);
		expect(resolveCurrentStep(empty)).toEqual({ state: empty, text: null });
	});
});

describe('syncToPlacedStamp', () => {
	it('points the cursor after the step the picked stamp was placed at', () => {
		const result = syncToPlacedStamp(state(['1', '', '', '2'], 0, 0), 0);
		expect(result.state).toMatchObject({ index: 3, selectedStep: 0 });
		expect(result.text).toBe('2');
	});

	it('works for a stamp that remembers no step: starts from the beginning, keeps the highlight', () => {
		const result = syncToPlacedStamp(state(['1', '', '2'], 2, 2), undefined);
		expect(result.state).toMatchObject({ index: 2, selectedStep: 2 });
		expect(result.text).toBe('2');
	});

	it('stays on the stamp step when it is the only filled one', () => {
		const result = syncToPlacedStamp(state(['', 'x', ''], 0, 0), 1);
		expect(result.state).toMatchObject({ index: 1, selectedStep: 1 });
	});

	it('does nothing for an empty pattern', () => {
		const empty = state([]);
		expect(syncToPlacedStamp(empty, 0)).toEqual({ state: empty, text: null });
	});
});
