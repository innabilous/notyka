import * as z from 'zod';

export const ToolModeSchema = z.enum(['select', 'pencil', 'stamp', 'eraser', 'ruler']);

export const StampCategorySchema = z.enum([
	'notes',
	'chords',
	'count',
	'clefs',
	'rests',
	'meter',
	'barmarks',
	'custom',
	'text',
	'draw',
	'shapes',
]);

export const ShapeTypeSchema = z.enum(['rect', 'circle', 'arrow']);
export const SelectionShapeSchema = z.enum(['lasso', 'rect']);
export const SelectionModeSchema = z.enum(['inside', 'intersect']);
export const EraserModeSchema = z.enum(['all', 'category', 'same']);
export const NoteNamingSystemSchema = z.enum([
	'solfege-uk',
	'solfege-it',
	'english',
	'german',
	'degrees',
	'degrees-roman',
]);

export const AutoCountItemSchema = z.object({
	id: z.string(),
	text: z.string(),
	enabled: z.boolean(),
});

const ShapeValuesSchema = <T extends z.ZodType>(value: T) =>
	z.object({ rect: value, circle: value, arrow: value });

const ColorPairSchema = z.object({
	main: z.string(),
	stroke: z.string(),
});

const VisibleToolsSchema = z.object({
	select: z.boolean(),
	pencil: z.boolean(),
	stamp: z.boolean(),
	eraser: z.boolean(),
	ruler: z.boolean(),
});

const VisibleStampCategoriesSchema = z.object({
	notes: z.boolean(),
	chords: z.boolean(),
	count: z.boolean(),
	clefs: z.boolean().default(false),
	rests: z.boolean().default(false),
	meter: z.boolean().default(false),
	barmarks: z.boolean().default(false),
	custom: z.boolean(),
	text: z.boolean(),
	draw: z.boolean(),
	shapes: z.boolean(),
});

export const EditorSettingsSchema = z.object({
	settingsVersion: z.number().int(),
	currentMode: ToolModeSchema,
	toolSizes: z.object({
		select: z.number(),
		pencil: z.number(),
		stamp: z.number(),
		eraser: z.number(),
		ruler: z.number(),
	}),
	toolColors: z.object({
		pencil: ColorPairSchema,
		stamp: ColorPairSchema,
	}),
	//! Використовуємо StampCategorySchema замість z.string()
	categoryColors: z.record(StampCategorySchema, ColorPairSchema).optional(),
	selectedNote: z.string(),
	selectedAccidental: z.string(),
	noteNamingSystem: NoteNamingSystemSchema.optional(),
	selectedChordRoot: z.string().optional(),
	selectedChordAccidental: z.string().optional(),
	selectedChordModifier: z.string().optional(),
	selectedChordSlash: z.boolean().optional(),
	selectedChordBassRoot: z.string().optional(),
	selectedChordBassAccidental: z.string().optional(),
	stampBadgeMode: z.boolean().optional(),
	activeStampText: z.string().optional(),
	stampCategory: StampCategorySchema.optional(),
	customStamps: z.array(z.string()).optional(),
	sizeLocked: z.boolean(),
	noteSizes: z.record(z.string(), z.number()),
	visibleTools: VisibleToolsSchema.optional(),
	visibleStampCategories: VisibleStampCategoriesSchema.optional(),
	//! Запамʼятований «власний» набір інтерфейсу, до якого можна повернутися з пресету
	customInterface: z
		.object({
			visibleTools: VisibleToolsSchema,
			visibleStampCategories: VisibleStampCategoriesSchema,
		})
		.nullable(),
	rulersVisible: z.boolean().optional(),
	rulersSnap: z.boolean().optional(),
	rulersSnapItems: z.boolean().optional(),
	rulersAttachContent: z.boolean().optional(),
	rulersShowDistance: z.boolean().optional(),
	rulersLockEqualDistance: z.boolean().optional(),
	compactRulers: z.boolean().optional(),
	selectionShape: SelectionShapeSchema.optional(),
	selectionMode: SelectionModeSchema.optional(),
	//! Рамка й «Перетин» — додаткові опції вибору, типово сховані (194)
	selectRectEnabled: z.boolean(),
	selectIntersectEnabled: z.boolean(),
	//! Що стирає гумка: усе, розділ чи такі самі (195)
	eraserMode: EraserModeSchema,
	customText: z.string().optional(),
	selectedShape: ShapeTypeSchema,
	shapeSizes: ShapeValuesSchema(z.number()),
	shapeColors: ShapeValuesSchema(ColorPairSchema),
	selectedCount: z.string(),
	selectedCustom: z.string(),
	drawDuplicateMode: z.boolean(),
	isAutoCountMode: z.boolean().optional(),
	countPattern: z.array(z.string()).optional(),
	autoCountSequence: z.array(AutoCountItemSchema).optional(),
});
