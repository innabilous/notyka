import { describe, expect, it } from 'vitest';
import {
	STAMP_CATEGORY_IDS,
	TOOL_MODES,
	isAccentSkin,
	isDarkSurfaceTone,
	isLightSurfaceTone,
	isSelectFilterCategory,
	isStampCategory,
	isToolMode,
	isShapeStamp,
	isDrawingStamp,
	isTextStamp,
	StampItem,
} from '@/types/editor.types';

describe('editor type guards', () => {
	it('accepts every tool mode and rejects anything else', () => {
		TOOL_MODES.forEach((mode) => expect(isToolMode(mode)).toBe(true));
		expect(isToolMode('brush')).toBe(false);
		expect(isToolMode(undefined)).toBe(false);
		expect(isToolMode(1)).toBe(false);
	});

	it('accepts every stamp category and rejects anything else', () => {
		STAMP_CATEGORY_IDS.forEach((cat) => expect(isStampCategory(cat)).toBe(true));
		expect(isStampCategory('all')).toBe(false);
		expect(isStampCategory(null)).toBe(false);
	});

	it('accepts stamp categories and "all" as select filters', () => {
		expect(isSelectFilterCategory('all')).toBe(true);
		STAMP_CATEGORY_IDS.forEach((cat) => expect(isSelectFilterCategory(cat)).toBe(true));
		expect(isSelectFilterCategory('none')).toBe(false);
	});

	it('validates appearance values', () => {
		expect(isAccentSkin('cobalt')).toBe(true);
		expect(isAccentSkin('neon')).toBe(false);
		expect(isDarkSurfaceTone('oled')).toBe(true);
		expect(isDarkSurfaceTone('cotton')).toBe(false);
		expect(isLightSurfaceTone('cotton')).toBe(true);
		expect(isLightSurfaceTone('oled')).toBe(false);
	});

	it('discriminates stamp items correctly via type guards', () => {
		const textStamp: StampItem = {
			id: '1',
			x: 10,
			y: 20,
			size: 15,
			text: 'note',
			mainColor: '#ff0000',
			strokeColor: 'transparent',
		};

		const drawStamp: StampItem = {
			id: '2',
			x: 30,
			y: 40,
			size: 20,
			isDrawing: true,
			text: '',
			mainColor: '#00ff00',
			strokeColor: 'transparent',
			paths: [{ points: [{ x: 1, y: 1 }] }],
		};

		const rectShapeStamp: StampItem = {
			id: '3',
			x: 50,
			y: 60,
			size: 25,
			text: '',
			category: 'shapes',
			shapeType: 'rect',
			width: 100,
			height: 50,
			mainColor: '#0000ff',
			strokeColor: '#ffffff',
		};

		const arrowShapeStamp: StampItem = {
			id: '4',
			x: 0,
			y: 0,
			size: 10,
			text: '',
			shapeType: 'arrow',
			endX: 100,
			endY: 100,
			mainColor: '#ef4444',
			strokeColor: 'transparent',
		};

		expect(isTextStamp(textStamp)).toBe(true);
		expect(isDrawingStamp(textStamp)).toBe(false);
		expect(isShapeStamp(textStamp)).toBe(false);

		expect(isDrawingStamp(drawStamp)).toBe(true);
		expect(isTextStamp(drawStamp)).toBe(false);
		expect(isShapeStamp(drawStamp)).toBe(false);

		expect(isShapeStamp(rectShapeStamp)).toBe(true);
		expect(isTextStamp(rectShapeStamp)).toBe(false);
		expect(isDrawingStamp(rectShapeStamp)).toBe(false);

		expect(isShapeStamp(arrowShapeStamp)).toBe(true);
		expect(isTextStamp(arrowShapeStamp)).toBe(false);
		expect(isDrawingStamp(arrowShapeStamp)).toBe(false);
	});
});
