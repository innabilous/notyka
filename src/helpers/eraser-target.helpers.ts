import { EraserMode, Point, StampItem, StrokeItem } from '@/types/editor.types';
import { getStampCategory } from '@/helpers/stamp.helpers';
import { isSyncTarget } from '@/helpers/stamp-sync.helpers';

/** The first item the eraser touched: pencil lines, or a stamp with its section and sign */
export type EraserTarget = { kind: 'pencil' } | { kind: 'stamp'; stamp: StampItem };

/** Whether the eraser in `mode` with `target` locked wipes pencil lines */
export function erasesPencil(mode: EraserMode, target: EraserTarget | null): boolean {
	return mode === 'all' || target?.kind === 'pencil';
}

/** Whether the eraser in `mode` with `target` locked wipes `stamp` */
export function erasesStamp(
	stamp: StampItem,
	mode: EraserMode,
	target: EraserTarget | null,
): boolean {
	if (mode === 'all') return true;
	if (target?.kind !== 'stamp') return false;
	const source = target.stamp;
	//! «Розділ» — той самий розділ; «Такі самі» — той самий знак чи тип фігури (як у синхронізації)
	return isSyncTarget(
		stamp,
		{
			category: getStampCategory(source),
			text: source.text,
			shapeType: source.shapeType,
			size: source.size,
			mainColor: source.mainColor,
			strokeColor: source.strokeColor,
		},
		mode === 'same' ? 'same' : 'category',
	);
}

function distanceToSegment(p: Point, ax: number, ay: number, bx: number, by: number): number {
	const dx = bx - ax;
	const dy = by - ay;
	const lengthSq = dx * dx + dy * dy;
	const t =
		lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / lengthSq));
	return Math.hypot(p.x - (ax + t * dx), p.y - (ay + t * dy));
}

/** Whether an eraser of `eraserWidth` at `p` touches the pencil `stroke` (its polyline) */
export function isPointOnStroke(p: Point, stroke: StrokeItem, eraserWidth: number): boolean {
	if (stroke.kind !== 'pencil' || stroke.points.length < 2) return false;
	const reach = (eraserWidth + stroke.width) / 2;
	const pts = stroke.points;
	if (pts.length < 4) return Math.hypot(p.x - pts[0], p.y - pts[1]) <= reach;
	for (let i = 2; i + 1 < pts.length; i += 2) {
		if (distanceToSegment(p, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]) <= reach) return true;
	}
	return false;
}
