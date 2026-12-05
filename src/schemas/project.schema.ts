import * as z from 'zod';
import { ShapeTypeSchema, StampCategorySchema } from './editor-settings.schema';

//! Ліміти схеми для захисту від переповнення та пошкоджених даних (Task 106)
export const MAX_ID_LENGTH = 128;
export const MAX_STROKE_COORDINATES = 50_000;
export const MAX_STROKES_PER_LAYER = 10_000;
export const MAX_LAYERS_PER_PROJECT = 10_000;
export const MAX_ERASERS_PER_PROJECT = 10_000;
export const MAX_RULERS_PER_PROJECT = 500;
export const MAX_HISTORY_ENTRIES = 500;

export const PointSchema = z.object({
	x: z.number(),
	y: z.number(),
});

export const RulerItemSchema = z.object({
	id: z.string().min(1).max(MAX_ID_LENGTH),
	y: z.number(),
});

export const StampDrawingPathSchema = z.object({
	points: z.array(PointSchema),
});

export const StampItemSchema = z.object({
	id: z.string().min(1).max(MAX_ID_LENGTH),
	x: z.number(),
	y: z.number(),
	size: z.number(),
	text: z.string(),
	mainColor: z.string(),
	strokeColor: z.string(),
	badgeMode: z.boolean().optional(),
	category: StampCategorySchema.optional(),
	isDrawing: z.boolean().optional(),
	initialSize: z.number().optional(),
	rawBounds: z
		.object({
			width: z.number(),
			height: z.number(),
		})
		.optional(),
	paths: z.array(StampDrawingPathSchema).optional(),
	strokeWidth: z.number().optional(),
	isAutoCount: z.boolean().optional(),
	autoCountIndex: z.number().optional(),
	autoCountSeqId: z.string().max(MAX_ID_LENGTH).optional(),
	shapeType: ShapeTypeSchema.optional(),
	width: z.number().optional(),
	height: z.number().optional(),
	endX: z.number().optional(),
	endY: z.number().optional(),
	rotation: z.number().optional(),
	autoOrigin: z
		.object({
			x: z.number(),
			y: z.number(),
			size: z.number(),
			text: z.string(),
			mainColor: z.string(),
			strokeColor: z.string(),
			rotation: z.number(),
		})
		.optional(),
});

export const StrokeKindSchema = z.enum(['pencil', 'eraser']);

export const StrokeItemSchema = z.object({
	id: z.string().min(1).max(MAX_ID_LENGTH),
	kind: StrokeKindSchema,
	color: z.string(),
	width: z.number().positive(),
	// Flat x, y pairs: an odd length or a non-finite value means a corrupted stroke
	points: z
		.array(z.number().refine(Number.isFinite, 'Coordinates must be finite'))
		.max(MAX_STROKE_COORDINATES, 'Stroke exceeds maximum coordinates limit')
		.refine((points) => points.length % 2 === 0, 'Points must come in x, y pairs'),
	seq: z.number().int().nonnegative(),
});

export const ProjectLayerSchema = z.discriminatedUnion('type', [
	z.object({
		type: z.literal('stroke'),
		id: z.string().min(1).max(MAX_ID_LENGTH),
		strokes: z.array(StrokeItemSchema).max(MAX_STROKES_PER_LAYER),
	}),
	z.object({
		type: z.literal('stamp'),
		id: z.string().min(1).max(MAX_ID_LENGTH),
		stamp: StampItemSchema,
	}),
]);

const StrokeRefSchema = z.number().int().nonnegative();

export const ProjectHistoryEntrySchema = z.object({
	rulers: z.array(RulerItemSchema).max(MAX_RULERS_PER_PROJECT),
	erasers: z.array(StrokeRefSchema).max(MAX_ERASERS_PER_PROJECT),
	layers: z
		.array(
			z.discriminatedUnion('type', [
				z.object({
					type: z.literal('stroke'),
					id: z.string().min(1).max(MAX_ID_LENGTH),
					strokes: z.array(StrokeRefSchema),
				}),
				z.object({
					type: z.literal('stamp'),
					id: z.string().min(1).max(MAX_ID_LENGTH),
					stamp: StampItemSchema,
				}),
			]),
		)
		.max(MAX_LAYERS_PER_PROJECT),
});

export const ProjectHistorySchema = z
	.object({
		strokes: z.array(StrokeItemSchema).max(MAX_STROKES_PER_LAYER * 2),
		entries: z.array(ProjectHistoryEntrySchema).min(1).max(MAX_HISTORY_ENTRIES),
		step: z.number().int().nonnegative(),
	})
	.refine((history) => history.step < history.entries.length, 'Step must point to an entry');

export const ProjectItemSchema = z.object({
	id: z.string().min(1).max(MAX_ID_LENGTH),
	title: z.string(),
	updatedAt: z.number(),
	thumbnail: z.string(),
	hasImage: z.boolean(),
	bgDataUrl: z.string().nullable(),
	layers: z.array(ProjectLayerSchema).max(MAX_LAYERS_PER_PROJECT),
	erasers: z.array(StrokeItemSchema).max(MAX_ERASERS_PER_PROJECT),
	history: ProjectHistorySchema,
	rulers: z.array(RulerItemSchema).max(MAX_RULERS_PER_PROJECT),
	width: z.number(),
	height: z.number(),
	cssW: z.number(),
	cssH: z.number(),
	unitScale: z.number().positive(),
	sourceScale: z.number().positive(),
	countPattern: z.array(z.string()).optional(),
});

export const ProjectMetaSchema = z.object({
	id: z.string().min(1).max(MAX_ID_LENGTH),
	title: z.string(),
	updatedAt: z.number(),
	thumbnail: z.string(),
	hasImage: z.boolean(),
	stampCount: z.number().int().nonnegative(),
});
