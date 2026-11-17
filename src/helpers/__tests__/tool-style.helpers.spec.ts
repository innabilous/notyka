import { describe, expect, it } from 'vitest';
import {
	ToolStyleState,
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
		expect(resolveToolSize(withState({ currentMode: 'stamp', stampCategory: 'shapes', selectedShape: 'circle' }))).toBe(6);
		expect(resolveToolSize(withState({ currentMode: 'select', stampCategory: 'shapes', selectedShape: 'arrow' }))).toBe(7);
	});

	it('ignores the shape size for tools that do not draw stamps', () => {
		expect(resolveToolSize(withState({ currentMode: 'pencil', stampCategory: 'shapes' }))).toBe(3);
	});
});

describe('resolveMainColor', () => {
	it('uses the pencil color for tools that are not stamp tools', () => {
		expect(resolveMainColor(withState({ currentMode: 'pencil' }))).toBe('#111111');
		expect(resolveMainColor(withState({ currentMode: 'eraser' }))).toBe('#111111');
	});

	it('uses the color of the stamp category', () => {
		expect(resolveMainColor(withState({ currentMode: 'stamp', stampCategory: 'chords' }))).toBe('#00aa00');
		expect(resolveMainColor(withState({ currentMode: 'select', stampCategory: 'notes' }))).toBe('#aa0000');
	});

	it('uses the fill color of the selected shape', () => {
		expect(resolveMainColor(withState({ currentMode: 'stamp', stampCategory: 'shapes', selectedShape: 'circle' }))).toBe('#00ff00');
		expect(resolveMainColor(withState({ currentMode: 'stamp', stampCategory: 'shapes', selectedShape: 'rect' }))).toBe('transparent');
	});

	it('draws an arrow in its outline color', () => {
		expect(resolveMainColor(withState({ currentMode: 'stamp', stampCategory: 'shapes', selectedShape: 'arrow' }))).toBe('#fedcba');
	});
});

describe('resolveStrokeColor', () => {
	it('uses the pencil outline color for tools that are not stamp tools', () => {
		expect(resolveStrokeColor(withState({ currentMode: 'pencil' }))).toBe('#222222');
	});

	it('uses the outline color of the stamp category', () => {
		expect(resolveStrokeColor(withState({ currentMode: 'stamp', stampCategory: 'chords' }))).toBe('#005500');
		expect(resolveStrokeColor(withState({ currentMode: 'stamp', stampCategory: 'notes' }))).toBe('transparent');
	});

	it('uses the outline color of the selected shape', () => {
		expect(resolveStrokeColor(withState({ currentMode: 'stamp', stampCategory: 'shapes', selectedShape: 'rect' }))).toBe('#ff0000');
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
		expect(resolveStrokeColor(arrow({ main: 'transparent', stroke: 'transparent' }))).toBe('#ef4444');
		expect(resolveMainColor(arrow({ main: '', stroke: '' }))).toBe('#ef4444');
	});

	it('gives the same color for the fill and the outline', () => {
		const state = arrow({ main: '#111111', stroke: '#222222' });
		expect(resolveMainColor(state)).toBe(resolveStrokeColor(state));
	});
});
