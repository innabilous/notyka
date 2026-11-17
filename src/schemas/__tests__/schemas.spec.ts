import { describe, expect, it } from 'vitest';
import { AppearanceConfigSchema } from '@/schemas/appearance.schema';
import {
	EditorSettingsSchema,
	StampCategorySchema,
	ToolModeSchema,
} from '@/schemas/editor-settings.schema';
import {
	ProjectItemSchema,
	SerializedHistoryLayerSchema,
	StampItemSchema,
} from '@/schemas/project.schema';
import { STAMP_CATEGORY_IDS, TOOL_MODES } from '@/types/editor.types';

describe('Zod schemas boundary validation', () => {
	it('validates AppearanceConfigSchema successfully with valid skin and tones', () => {
		const validConfig = {
			accentSkin: 'cobalt',
			darkTone: 'obsidian',
			lightTone: 'cotton',
		};
		const result = AppearanceConfigSchema.safeParse(validConfig);
		expect(result.success).toBe(true);
	});

	it('fails AppearanceConfigSchema on invalid accentSkin', () => {
		const invalidConfig = {
			accentSkin: 'neon-pink',
			darkTone: 'obsidian',
			lightTone: 'cotton',
		};
		const result = AppearanceConfigSchema.safeParse(invalidConfig);
		expect(result.success).toBe(false);
	});

	it('validates EditorSettingsSchema successfully with required toolSizes and toolColors', () => {
		const validSettings = {
			currentMode: 'pencil',
			toolSizes: {
				select: 24,
				pencil: 4,
				stamp: 28,
				eraser: 30,
				ruler: 10,
			},
			toolColors: {
				pencil: { main: '#ef4444', stroke: '#000000' },
				stamp: { main: '#3b82f6', stroke: 'transparent' },
			},
			selectedNote: 'До',
			selectedAccidental: '',
			sizeLocked: false,
			noteSizes: { До: 28 },
			deleteBtnOn: true,
		};
		const result = EditorSettingsSchema.safeParse(validSettings);
		expect(result.success).toBe(true);
	});

	const validProject = {
		id: 'proj_123',
		title: 'Test Song',
		updatedAt: 1700000000000,
		thumbnail: 'data:image/png;base64,aaa',
		hasImage: false,
		bgDataUrl: null,
		baseDataUrl: null,
		stamps: [],
		rulers: [],
		width: 1240,
		height: 1754,
		cssW: 600,
		cssH: 800,
		unitScale: 3.44,
	};

	it('validates ProjectItemSchema correctly with valid properties', () => {
		const result = ProjectItemSchema.safeParse(validProject);
		expect(result.success).toBe(true);
	});

	it('rejects ProjectItemSchema without unitScale', () => {
		const withoutUnitScale: Record<string, unknown> = { ...validProject };
		delete withoutUnitScale.unitScale;
		expect(ProjectItemSchema.safeParse(withoutUnitScale).success).toBe(false);
	});

	it('rejects ProjectItemSchema with non-positive unitScale', () => {
		expect(ProjectItemSchema.safeParse({ ...validProject, unitScale: 0 }).success).toBe(false);
		expect(ProjectItemSchema.safeParse({ ...validProject, unitScale: -2 }).success).toBe(false);
	});
});

describe('Zod schemas negative cases', () => {
	const validStamp = {
		id: 'st1',
		x: 10,
		y: 20,
		size: 8,
		text: 'До',
		mainColor: '#ef4444',
		strokeColor: 'transparent',
	};

	const validSettings = {
		currentMode: 'pencil',
		toolSizes: { select: 8, pencil: 2, stamp: 8, eraser: 24, ruler: 24 },
		toolColors: {
			pencil: { main: '#ef4444', stroke: '#000000' },
			stamp: { main: '#ef4444', stroke: 'transparent' },
		},
		selectedNote: 'До',
		selectedAccidental: '',
		sizeLocked: true,
		noteSizes: {},
		deleteBtnOn: true,
	};

	it('validates a minimal stamp and rejects broken ones', () => {
		expect(StampItemSchema.safeParse(validStamp).success).toBe(true);

		const withoutId: Record<string, unknown> = { ...validStamp };
		delete withoutId.id;
		expect(StampItemSchema.safeParse(withoutId).success).toBe(false);

		expect(StampItemSchema.safeParse({ ...validStamp, category: 'unknown' }).success).toBe(false);
		expect(StampItemSchema.safeParse({ ...validStamp, shapeType: 'triangle' }).success).toBe(false);
		expect(StampItemSchema.safeParse({ ...validStamp, x: '10' }).success).toBe(false);
	});

	it('validates drawing paths of a stamp', () => {
		const drawing = {
			...validStamp,
			isDrawing: true,
			paths: [{ points: [{ x: 0, y: 0 }] }],
		};
		expect(StampItemSchema.safeParse(drawing).success).toBe(true);
		expect(StampItemSchema.safeParse({ ...drawing, paths: [{ points: [{ x: 0 }] }] }).success).toBe(
			false,
		);
	});

	it('discriminates history layers by type', () => {
		expect(SerializedHistoryLayerSchema.safeParse({ type: 'stroke', id: 'base' }).success).toBe(true);
		expect(
			SerializedHistoryLayerSchema.safeParse({ type: 'stamp', id: 'st1', stamp: validStamp }).success,
		).toBe(true);
		expect(SerializedHistoryLayerSchema.safeParse({ type: 'stamp', id: 'st1' }).success).toBe(false);
		expect(SerializedHistoryLayerSchema.safeParse({ type: 'image', id: 'x' }).success).toBe(false);
	});

	it('rejects editor settings with an unknown tool or missing tool size', () => {
		expect(EditorSettingsSchema.safeParse(validSettings).success).toBe(true);
		expect(EditorSettingsSchema.safeParse({ ...validSettings, currentMode: 'brush' }).success).toBe(
			false,
		);
		expect(
			EditorSettingsSchema.safeParse({
				...validSettings,
				toolSizes: { select: 8, pencil: 2, stamp: 8, eraser: 24 },
			}).success,
		).toBe(false);
	});

	it('keeps enum schemas in sync with the runtime constants', () => {
		expect([...ToolModeSchema.options].sort()).toEqual([...TOOL_MODES].sort());
		expect([...StampCategorySchema.options].sort()).toEqual([...STAMP_CATEGORY_IDS].sort());
	});
});
