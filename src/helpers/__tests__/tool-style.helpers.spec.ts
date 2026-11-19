import { describe, expect, it } from 'vitest';
import {
	ToolStyleState,
	applyColorChange,
	applySizeChange,
	resolveMainColor,
	resolveStrokeColor,
	resolveToolSize,
} from '@/helpers/tool-style.helpers';

const baseState: ToolStyleState = {
	currentMode: 'pencil',
	stampCategory: 'notes',
	selectedShape: 'rect',
	toolSizes: { select: 8, pencil: 3, stamp: 12, eraser: 30, ruler: 20 },
	toolColors: {
		pencil: { main: '#111111', stroke: '#222222' },
		stamp: { main: '#333333', stroke: '#444444' },
	},
	categoryColors: {
		notes: { main: '#aa0000', stroke: 'transparent' },
		chords: { main: '#00aa00', stroke: '#005500' },
		count: { main: '#0000aa', stroke: 'transparent' },
		clefs: { main: '#aa0000', stroke: 'transparent' },
		rests: { main: '#aa0000', stroke: 'transparent' },
		meter: { main: '#aa0000', stroke: 'transparent' },
		barmarks: { main: '#aa0000', stroke: 'transparent' },
		custom: { main: '#aaaa00', stroke: 'transparent' },
		text: { main: '#aa00aa', stroke: 'transparent' },
		draw: { main: '#00aaaa', stroke: 'transparent' },
		shapes: { main: 'transparent', stroke: '#ef4444' },
	},
	shapeSizes: { rect: 5, circle: 6, arrow: 7 },
	shapeColors: {
		rect: { main: 'transparent', stroke: '#ff0000' },
		circle: { main: '#00ff00', stroke: '#0000ff' },
		arrow: { main: '#abcdef', stroke: '#fedcba' },
	},
};

function withState(overrides: Partial<ToolStyleState>): ToolStyleState {
	return { ...baseState, ...overrides };
}

describe('resolveToolSize', () => {
	it('uses the size of the current tool', () => {
		expect(resolveToolSize(withState({ currentMode: 'pencil' }))).toBe(3);
		expect(resolveToolSize(withState({ currentMode: 'eraser' }))).toBe(30);
		expect(resolveToolSize(withState({ currentMode: 'stamp' }))).toBe(12);
		expect(resolveToolSize(withState({ currentMode: 'ruler' }))).toBe(20);
	});

	it('shows the stamp size for the selection tool, not its own', () => {
		expect(resolveToolSize(withState({ currentMode: 'select' }))).toBe(12);
	});

	it('uses the shape size while a shape stamp is active', () => {
		expect(
			resolveToolSize(
				withState({ currentMode: 'stamp', stampCategory: 'shapes', selectedShape: 'circle' }),
			),
		).toBe(6);
		expect(
			resolveToolSize(
				withState({ currentMode: 'select', stampCategory: 'shapes', selectedShape: 'arrow' }),
			),
		).toBe(7);
	});

	it('ignores the shape size for tools that do not draw stamps', () => {
		expect(resolveToolSize(withState({ currentMode: 'pencil', stampCategory: 'shapes' }))).toBe(
			3,
		);
	});
});

describe('resolveMainColor', () => {
	it('uses the pencil color for tools that are not stamp tools', () => {
		expect(resolveMainColor(withState({ currentMode: 'pencil' }))).toBe('#111111');
		expect(resolveMainColor(withState({ currentMode: 'eraser' }))).toBe('#111111');
	});

	it('uses the color of the stamp category', () => {
		expect(resolveMainColor(withState({ currentMode: 'stamp', stampCategory: 'chords' }))).toBe(
			'#00aa00',
		);
		expect(resolveMainColor(withState({ currentMode: 'select', stampCategory: 'notes' }))).toBe(
			'#aa0000',
		);
	});

	it('uses the fill color of the selected shape', () => {
		expect(
			resolveMainColor(
				withState({ currentMode: 'stamp', stampCategory: 'shapes', selectedShape: 'circle' }),
			),
		).toBe('#00ff00');
		expect(
			resolveMainColor(
				withState({ currentMode: 'stamp', stampCategory: 'shapes', selectedShape: 'rect' }),
			),
		).toBe('transparent');
	});

	it('draws an arrow in its outline color', () => {
		expect(
			resolveMainColor(
				withState({ currentMode: 'stamp', stampCategory: 'shapes', selectedShape: 'arrow' }),
			),
		).toBe('#fedcba');
	});
});

describe('resolveStrokeColor', () => {
	it('uses the pencil outline color for tools that are not stamp tools', () => {
		expect(resolveStrokeColor(withState({ currentMode: 'pencil' }))).toBe('#222222');
	});

	it('uses the outline color of the stamp category', () => {
		expect(resolveStrokeColor(withState({ currentMode: 'stamp', stampCategory: 'chords' }))).toBe(
			'#005500',
		);
		expect(resolveStrokeColor(withState({ currentMode: 'stamp', stampCategory: 'notes' }))).toBe(
			'transparent',
		);
	});

	it('uses the outline color of the selected shape', () => {
		expect(
			resolveStrokeColor(
				withState({ currentMode: 'stamp', stampCategory: 'shapes', selectedShape: 'rect' }),
			),
		).toBe('#ff0000');
	});
});

describe('arrow color', () => {
	const arrow = (colors: { main: string; stroke: string }): ToolStyleState =>
		withState({
			currentMode: 'stamp',
			stampCategory: 'shapes',
			selectedShape: 'arrow',
			shapeColors: { ...baseState.shapeColors, arrow: colors },
		});

	it('falls back to the fill color when the outline is transparent', () => {
		expect(resolveStrokeColor(arrow({ main: '#123456', stroke: 'transparent' }))).toBe('#123456');
		expect(resolveMainColor(arrow({ main: '#123456', stroke: 'transparent' }))).toBe('#123456');
	});

	it('falls back to the accent color when both are transparent or empty', () => {
		expect(resolveStrokeColor(arrow({ main: 'transparent', stroke: 'transparent' }))).toBe(
			'#ef4444',
		);
		expect(resolveMainColor(arrow({ main: '', stroke: '' }))).toBe('#ef4444');
	});

	it('gives the same color for the fill and the outline', () => {
		const state = arrow({ main: '#111111', stroke: '#222222' });
		expect(resolveMainColor(state)).toBe(resolveStrokeColor(state));
	});
});

describe('applyColorChange', () => {
	const stampState = (overrides: Partial<ToolStyleState> = {}): ToolStyleState =>
		withState({ currentMode: 'stamp', stampCategory: 'chords', ...overrides });

	describe('pencil', () => {
		it('changes only the pencil fill color', () => {
			const change = applyColorChange(withState({ currentMode: 'pencil' }), 'main', '#abcdef');
			expect(change.toolColors.pencil).toEqual({ main: '#abcdef', stroke: '#222222' });
			expect(change.toolColors.stamp).toBe(baseState.toolColors.stamp);
			expect(change.stamp).toBeNull();
			expect(change.outlineDisabled).toBe(false);
		});

		it('changes only the pencil outline color', () => {
			const change = applyColorChange(withState({ currentMode: 'eraser' }), 'stroke', '#abcdef');
			expect(change.toolColors.pencil).toEqual({ main: '#111111', stroke: '#abcdef' });
		});

		it('leaves categories and shapes untouched', () => {
			const change = applyColorChange(withState({ currentMode: 'pencil' }), 'main', '#abcdef');
			expect(change.categoryColors).toBe(baseState.categoryColors);
			expect(change.shapeColors).toBe(baseState.shapeColors);
		});
	});

	describe('stamp category', () => {
		it('changes the fill of the current category and keeps its outline on the stamp', () => {
			const change = applyColorChange(stampState(), 'main', '#123456');
			expect(change.categoryColors.chords).toEqual({ main: '#123456', stroke: '#005500' });
			expect(change.stamp).toEqual({ main: '#123456', stroke: '#005500' });
		});

		it('changes the outline of the current category and keeps its fill on the stamp', () => {
			const change = applyColorChange(stampState(), 'stroke', '#654321');
			expect(change.categoryColors.chords).toEqual({ main: '#00aa00', stroke: '#654321' });
			expect(change.stamp).toEqual({ main: '#00aa00', stroke: '#654321' });
		});

		it('leaves other categories, the pencil and shapes untouched', () => {
			const change = applyColorChange(stampState(), 'main', '#123456');
			expect(change.categoryColors.notes).toBe(baseState.categoryColors.notes);
			expect(change.toolColors).toBe(baseState.toolColors);
			expect(change.shapeColors).toBe(baseState.shapeColors);
		});

		it('works the same for the selection tool', () => {
			const change = applyColorChange(stampState({ currentMode: 'select' }), 'main', '#123456');
			expect(change.categoryColors.chords.main).toBe('#123456');
		});

		it('reports a turned off outline', () => {
			expect(applyColorChange(stampState(), 'stroke', 'transparent').outlineDisabled).toBe(true);
		});

		it('does not report a transparent fill as a disabled outline', () => {
			expect(applyColorChange(stampState(), 'main', 'transparent').outlineDisabled).toBe(false);
		});
	});

	describe('shapes', () => {
		const shapeState = (shape: 'rect' | 'circle' | 'arrow') =>
			stampState({ stampCategory: 'shapes', selectedShape: shape });

		it('changes the color of the selected shape only', () => {
			const change = applyColorChange(shapeState('circle'), 'main', '#112233');
			expect(change.shapeColors.circle).toEqual({ main: '#112233', stroke: '#0000ff' });
			expect(change.shapeColors.rect).toBe(baseState.shapeColors.rect);
			expect(change.categoryColors).toBe(baseState.categoryColors);
		});

		it('pushes the unchanged half of the shape colors to the stamp', () => {
			const change = applyColorChange(shapeState('rect'), 'stroke', '#445566');
			expect(change.stamp).toEqual({ main: 'transparent', stroke: '#445566' });
		});

		it('gives an arrow one color for both fill and outline, whichever kind changed', () => {
			for (const kind of ['main', 'stroke'] as const) {
				const change = applyColorChange(shapeState('arrow'), kind, '#778899');
				expect(change.shapeColors.arrow).toEqual({ main: '#778899', stroke: '#778899' });
				expect(change.stamp).toEqual({ main: '#778899', stroke: '#778899' });
				expect(change.isArrow).toBe(true);
				expect(change.outlineDisabled).toBe(false);
			}
		});

		it('does not report a disabled outline for an arrow', () => {
			expect(
				applyColorChange(shapeState('arrow'), 'stroke', 'transparent').outlineDisabled,
			).toBe(false);
		});
	});

	it('does not mutate the input state', () => {
		const snapshot = JSON.stringify(baseState);
		applyColorChange(baseState, 'main', '#000001');
		applyColorChange(withState({ currentMode: 'stamp' }), 'stroke', '#000002');
		expect(JSON.stringify(baseState)).toBe(snapshot);
	});
});

describe('applySizeChange', () => {
	it('sets the size of the current tool', () => {
		const change = applySizeChange(withState({ currentMode: 'pencil' }), 9);
		expect(change.toolSizes).toEqual({ ...baseState.toolSizes, pencil: 9 });
		expect(change.shapeSizes).toBe(baseState.shapeSizes);
		expect(change.isRememberable).toBe(false);
	});

	it('also moves the stamp size when the selection tool is resized', () => {
		const change = applySizeChange(withState({ currentMode: 'select' }), 15);
		expect(change.toolSizes.select).toBe(15);
		expect(change.toolSizes.stamp).toBe(15);
	});

	it('remembers a stamp size per text only for stamps that are not shapes', () => {
		expect(applySizeChange(withState({ currentMode: 'stamp' }), 10).isRememberable).toBe(true);
		expect(applySizeChange(withState({ currentMode: 'select' }), 10).isRememberable).toBe(true);
		expect(
			applySizeChange(withState({ currentMode: 'stamp', stampCategory: 'shapes' }), 10)
				.isRememberable,
		).toBe(false);
	});

	it('stores the size of a shape under that shape', () => {
		const change = applySizeChange(
			withState({ currentMode: 'stamp', stampCategory: 'shapes', selectedShape: 'circle' }),
			11,
		);
		expect(change.shapeSizes).toEqual({ ...baseState.shapeSizes, circle: 11 });
		// The size of the current tool is stored as well, so switching back to stamps keeps it
		expect(change.toolSizes.stamp).toBe(11);
	});

	it('does not mutate the input state', () => {
		const snapshot = JSON.stringify(baseState);
		applySizeChange(baseState, 4);
		applySizeChange(withState({ currentMode: 'select' }), 4);
		expect(JSON.stringify(baseState)).toBe(snapshot);
	});
});
