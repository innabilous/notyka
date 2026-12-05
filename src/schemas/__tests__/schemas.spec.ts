import { describe, expect, it } from 'vitest';
import { AppearanceConfigSchema } from '@/schemas/appearance.schema';
import {
	EditorSettingsSchema,
	NoteNamingSystemSchema,
	StampCategorySchema,
	ToolModeSchema,
} from '@/schemas/editor-settings.schema';
import { ProjectItemSchema, StampItemSchema, StrokeItemSchema } from '@/schemas/project.schema';
import { NOTE_NAMING_SYSTEM_IDS, STAMP_CATEGORY_IDS, TOOL_MODES } from '@/types/editor.types';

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
			settingsVersion: 1,
			currentMode: 'pencil',
			selectRectEnabled: false,
			selectIntersectEnabled: false,
			eraserMode: 'category',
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
			noteNamingSystem: 'solfege-uk',
			sizeLocked: false,
			noteSizes: { До: 28 },
			selectedShape: 'rect',
			shapeSizes: { rect: 2, circle: 2, arrow: 2 },
			shapeColors: {
				rect: { main: 'transparent', stroke: '#ef4444' },
				circle: { main: 'transparent', stroke: '#ef4444' },
				arrow: { main: '#ef4444', stroke: '#ef4444' },
			},
			selectedCount: '1',
			selectedCustom: '',
			drawDuplicateMode: false,
			customInterface: null,
		};
		const result = EditorSettingsSchema.safeParse(validSettings);
		expect(result.success).toBe(true);
	});

	it('validates NoteNamingSystemSchema against all known IDs', () => {
		for (const systemId of NOTE_NAMING_SYSTEM_IDS) {
			expect(NoteNamingSystemSchema.safeParse(systemId).success).toBe(true);
		}
		expect(NoteNamingSystemSchema.safeParse('latin').success).toBe(false);
	});

	const validProject = {
		id: 'proj_123',
		title: 'Test Song',
		updatedAt: 1700000000000,
		thumbnail: 'data:image/png;base64,aaa',
		hasImage: false,
		bgDataUrl: null,
		layers: [{ type: 'stroke', id: 'base', strokes: [] }],
		erasers: [],
		history: {
			strokes: [],
			entries: [
				{ rulers: [], erasers: [], layers: [{ type: 'stroke', id: 'base', strokes: [] }] },
			],
			step: 0,
		},
		rulers: [],
		width: 1240,
		height: 1754,
		cssW: 600,
		cssH: 800,
		unitScale: 3.44,
		sourceScale: 1,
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

	it('rejects ProjectItemSchema without a positive sourceScale', () => {
		const withoutSourceScale: Record<string, unknown> = { ...validProject };
		delete withoutSourceScale.sourceScale;
		expect(ProjectItemSchema.safeParse(withoutSourceScale).success).toBe(false);
		expect(ProjectItemSchema.safeParse({ ...validProject, sourceScale: 0 }).success).toBe(false);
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
		settingsVersion: 1,
		currentMode: 'pencil',
		selectRectEnabled: false,
		selectIntersectEnabled: false,
		eraserMode: 'category',
		toolSizes: { select: 8, pencil: 2, stamp: 8, eraser: 24, ruler: 24 },
		toolColors: {
			pencil: { main: '#ef4444', stroke: '#000000' },
			stamp: { main: '#ef4444', stroke: 'transparent' },
		},
		selectedNote: 'До',
		selectedAccidental: '',
		sizeLocked: true,
		noteSizes: {},
		selectedShape: 'rect',
		shapeSizes: { rect: 2, circle: 2, arrow: 2 },
		shapeColors: {
			rect: { main: 'transparent', stroke: '#ef4444' },
			circle: { main: 'transparent', stroke: '#ef4444' },
			arrow: { main: '#ef4444', stroke: '#ef4444' },
		},
		selectedCount: '1',
		selectedCustom: '',
		drawDuplicateMode: false,
		customInterface: null,
	};

	it('validates a minimal stamp and rejects broken ones', () => {
		expect(StampItemSchema.safeParse(validStamp).success).toBe(true);

		const withoutId: Record<string, unknown> = { ...validStamp };
		delete withoutId.id;
		expect(StampItemSchema.safeParse(withoutId).success).toBe(false);

		expect(StampItemSchema.safeParse({ ...validStamp, category: 'unknown' }).success).toBe(false);
		expect(StampItemSchema.safeParse({ ...validStamp, category: 'clefs' }).success).toBe(true);
		expect(StampItemSchema.safeParse({ ...validStamp, category: 'rests' }).success).toBe(true);
		expect(StampItemSchema.safeParse({ ...validStamp, category: 'meter' }).success).toBe(true);
		expect(StampItemSchema.safeParse({ ...validStamp, category: 'barmarks' }).success).toBe(true);
		expect(StampItemSchema.safeParse({ ...validStamp, shapeType: 'triangle' }).success).toBe(
			false,
		);
		expect(StampItemSchema.safeParse({ ...validStamp, x: '10' }).success).toBe(false);
	});

	it('validates drawing paths of a stamp', () => {
		const drawing = {
			...validStamp,
			isDrawing: true,
			paths: [{ points: [{ x: 0, y: 0 }] }],
		};
		expect(StampItemSchema.safeParse(drawing).success).toBe(true);
		expect(
			StampItemSchema.safeParse({ ...drawing, paths: [{ points: [{ x: 0 }] }] }).success,
		).toBe(false);
	});

	describe('strokes in projects', () => {
		const validStroke = {
			id: 'stroke_1',
			kind: 'pencil',
			color: '#ef4444',
			width: 4,
			points: [0, 0, 5, 5],
			seq: 0,
		};

		const projectWith = (layers: unknown[], erasers: unknown[] = []) => ({
			id: 'p',
			title: 'T',
			updatedAt: 1,
			thumbnail: '',
			hasImage: false,
			bgDataUrl: null,
			layers,
			erasers,
			history: {
				strokes: [],
				entries: [
					{ rulers: [], erasers: [], layers: [{ type: 'stroke', id: 'base', strokes: [] }] },
				],
				step: 0,
			},
			rulers: [],
			width: 1240,
			height: 1754,
			cssW: 340,
			cssH: 480,
			unitScale: 3.4,
			sourceScale: 1,
		});

		it('accepts stroke and stamp layers with erasers', () => {
			const project = projectWith(
				[
					{ type: 'stroke', id: 'base', strokes: [validStroke] },
					{ type: 'stamp', id: 'st1', stamp: validStamp },
				],
				[{ ...validStroke, id: 'e1', kind: 'eraser', seq: 1 }],
			);
			expect(ProjectItemSchema.safeParse(project).success).toBe(true);
		});

		it('rejects strokes with an odd number of coordinates', () => {
			const broken = { ...validStroke, points: [0, 0, 5] };
			expect(
				ProjectItemSchema.safeParse(
					projectWith([{ type: 'stroke', id: 'base', strokes: [broken] }]),
				).success,
			).toBe(false);
		});

		it('rejects non-finite coordinates, bad widths, unknown kinds and negative sequence', () => {
			const parse = (overrides: Record<string, unknown>) =>
				ProjectItemSchema.safeParse(
					projectWith([
						{ type: 'stroke', id: 'base', strokes: [{ ...validStroke, ...overrides }] },
					]),
				).success;

			expect(parse({ points: [0, Number.POSITIVE_INFINITY] })).toBe(false);
			expect(parse({ points: [0, Number.NaN] })).toBe(false);
			expect(parse({ width: 0 })).toBe(false);
			expect(parse({ kind: 'marker' })).toBe(false);
			expect(parse({ seq: -1 })).toBe(false);
			expect(parse({ seq: 1.5 })).toBe(false);
			expect(parse({})).toBe(true);
		});

		it('rejects layers of unknown type and projects without erasers', () => {
			expect(
				ProjectItemSchema.safeParse(projectWith([{ type: 'image', id: 'x' }])).success,
			).toBe(false);
			const withoutErasers: Record<string, unknown> = { ...projectWith([]) };
			delete withoutErasers.erasers;
			expect(ProjectItemSchema.safeParse(withoutErasers).success).toBe(false);
		});
	});

	it('requires the shape, count, custom and duplicate settings and validates them', () => {
		const without = (key: keyof typeof validSettings): Record<string, unknown> => {
			const copy: Record<string, unknown> = { ...validSettings };
			delete copy[key];
			return copy;
		};
		for (const key of [
			'selectedShape',
			'shapeSizes',
			'shapeColors',
			'selectedCount',
			'selectedCustom',
			'drawDuplicateMode',
		] as const) {
			expect(EditorSettingsSchema.safeParse(without(key)).success).toBe(false);
		}
		expect(
			EditorSettingsSchema.safeParse({ ...validSettings, selectedShape: 'triangle' }).success,
		).toBe(false);
		expect(
			EditorSettingsSchema.safeParse({ ...validSettings, shapeSizes: { rect: 2, circle: 2 } })
				.success,
		).toBe(false);
	});

	it('rejects editor settings with an unknown tool or missing tool size', () => {
		expect(EditorSettingsSchema.safeParse(validSettings).success).toBe(true);
		expect(
			EditorSettingsSchema.safeParse({ ...validSettings, currentMode: 'brush' }).success,
		).toBe(false);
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

	describe('schema boundaries and limits (Task 106)', () => {
		it('rejects IDs longer than MAX_ID_LENGTH or empty', () => {
			const tooLongId = 'a'.repeat(129);
			expect(StampItemSchema.safeParse({ ...validStamp, id: tooLongId }).success).toBe(false);
			expect(StampItemSchema.safeParse({ ...validStamp, id: '' }).success).toBe(false);
		});

		it('rejects stroke coordinates exceeding MAX_STROKE_COORDINATES', () => {
			const excessivePoints = new Array(50_002).fill(0);
			expect(
				StrokeItemSchema.safeParse({
					id: 's1',
					kind: 'pencil',
					color: '#000',
					width: 2,
					points: excessivePoints,
					seq: 0,
				}).success,
			).toBe(false);
		});

		it('rejects project when rulers exceed limit', () => {
			const excessiveRulers = new Array(501).fill(null).map((_, i) => ({ id: `r_${i}`, y: i }));
			expect(
				ProjectItemSchema.safeParse({
					id: 'p1',
					title: 'Title',
					updatedAt: 1,
					thumbnail: '',
					hasImage: false,
					bgDataUrl: null,
					layers: [],
					erasers: [],
					history: {
						strokes: [],
						entries: [{ rulers: [], erasers: [], layers: [] }],
						step: 0,
					},
					rulers: excessiveRulers,
					width: 100,
					height: 100,
					cssW: 100,
					cssH: 100,
					unitScale: 1,
					sourceScale: 1,
				}).success,
			).toBe(false);
		});
	});
});
