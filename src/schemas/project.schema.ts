import * as z from 'zod';
import { ShapeTypeSchema, StampCategorySchema } from './editor-settings.schema';

export const PointSchema = z.object({
	x: z.number(),
	y: z.number(),
});

export const RulerItemSchema = z.object({
	id: z.string(),
	y: z.number(),
});

export const StampDrawingPathSchema = z.object({
	points: z.array(PointSchema),
});

export const StampItemSchema = z.object({
	id: z.string(),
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
	autoCountSeqId: z.string().optional(),
	shapeType: ShapeTypeSchema.optional(),
	width: z.number().optional(),
	height: z.number().optional(),
	endX: z.number().optional(),
	endY: z.number().optional(),
	rotation: z.number().optional(),
});

export const StrokeKindSchema = z.enum(['pencil', 'eraser']);

export const StrokeItemSchema = z.object({
	id: z.string(),
	kind: StrokeKindSchema,
	color: z.string(),
	width: z.number().positive(),
	// Flat x, y pairs: an odd length or a non-finite value means a corrupted stroke
	points: z
		.array(z.number().refine(Number.isFinite, 'Coordinates must be finite'))
		.refine((points) => points.length % 2 === 0, 'Points must come in x, y pairs'),
	seq: z.number().int().nonnegative(),
});

export const ProjectLayerSchema = z.discriminatedUnion('type', [
	z.object({
		type: z.literal('stroke'),
		id: z.string(),
		strokes: z.array(StrokeItemSchema),
	}),
	z.object({
		type: z.literal('stamp'),
		id: z.string(),
		stamp: StampItemSchema,
	}),
]);

const StrokeRefSchema = z.number().int().nonnegative();

export const ProjectHistoryEntrySchema = z.object({
	rulers: z.array(RulerItemSchema),
	erasers: z.array(StrokeRefSchema),
	layers: z.array(
		z.discriminatedUnion('type', [
			z.object({
				type: z.literal('stroke'),
				id: z.string(),
				strokes: z.array(StrokeRefSchema),
			}),
			z.object({
				type: z.literal('stamp'),
				id: z.string(),
				stamp: StampItemSchema,
			}),
		]),
	),
});

export const ProjectHistorySchema = z
	.object({
		strokes: z.array(StrokeItemSchema),
		entries: z.array(ProjectHistoryEntrySchema).min(1),
		step: z.number().int().nonnegative(),
	})
	.refine((history) => history.step < history.entries.length, 'Step must point to an entry');

export const ProjectItemSchema = z.object({
	id: z.string(),
	title: z.string(),
	updatedAt: z.number(),
	thumbnail: z.string(),
	hasImage: z.boolean(),
	bgDataUrl: z.string().nullable(),
	layers: z.array(ProjectLayerSchema),
	erasers: z.array(StrokeItemSchema),
	history: ProjectHistorySchema,
	rulers: z.array(RulerItemSchema),
	width: z.number(),
	height: z.number(),
	cssW: z.number(),
	cssH: z.number(),
	unitScale: z.number().positive(),
	countPattern: z.array(z.string()).optional(),
});

export const ProjectMetaSchema = z.object({
	id: z.string(),
	title: z.string(),
	updatedAt: z.number(),
	thumbnail: z.string(),
	hasImage: z.boolean(),
	stampCount: z.number().int().nonnegative(),
});
