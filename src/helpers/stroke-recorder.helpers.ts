import { Point, StrokeItem, StrokeKind } from '@/types/editor.types';
import { lerpPoint, midPoint, roundPoints } from '@/helpers/stroke.helpers';

export interface StrokeRecorderOptions {
	id: string;
	kind: StrokeKind;
	color: string;
	width: number;
	seq: number;
	startPoint: Point;
}

export interface StrokeSegment {
	type: 'dot' | 'line' | 'quad';
	from?: Point;
	to: Point;
	ctrl?: Point;
}

//! Чистий рекордер штриха для однакової геометрії при живому малюванні та replay (Task 102)
export class StrokeRecorder {
	private draft: StrokeItem;
	private smoothPos: Point | null = null;
	private lastMid: Point | null = null;
	private hasMoved = false;

	constructor(options: StrokeRecorderOptions) {
		this.draft = {
			id: options.id,
			kind: options.kind,
			color: options.color,
			width: options.width,
			seq: options.seq,
			points: [options.startPoint.x, options.startPoint.y],
		};
		if (options.kind === 'pencil') {
			this.smoothPos = options.startPoint;
			this.lastMid = options.startPoint;
		}
	}

	public get currentPoints(): readonly number[] {
		return this.draft.points;
	}

	public addPoint(pt: Point, smoothFactor = 0.5): StrokeSegment {
		this.hasMoved = true;
		if (this.draft.kind === 'eraser') {
			const lastX = this.draft.points[this.draft.points.length - 2];
			const lastY = this.draft.points[this.draft.points.length - 1];
			this.draft.points.push(pt.x, pt.y);
			return {
				type: 'line',
				from: { x: lastX, y: lastY },
				to: pt,
			};
		}

		// Pencil smoothing
		const prev = this.smoothPos ?? pt;
		const newSmooth = lerpPoint(prev, pt, smoothFactor);
		this.smoothPos = newSmooth;
		this.draft.points.push(newSmooth.x, newSmooth.y);

		const mid = midPoint(prev, newSmooth);
		const segment: StrokeSegment = {
			type: 'quad',
			from: this.lastMid ?? prev,
			ctrl: prev,
			to: mid,
		};
		this.lastMid = mid;
		return segment;
	}

	public finish(finalPt?: Point): { stroke: StrokeItem; finalSegment?: StrokeSegment } {
		if (this.draft.kind === 'pencil') {
			if (!this.hasMoved) {
				return {
					stroke: { ...this.draft, points: roundPoints(this.draft.points) },
					finalSegment: {
						type: 'dot',
						to: { x: this.draft.points[0], y: this.draft.points[1] },
					},
				};
			}
			if (finalPt && this.lastMid && this.smoothPos) {
				this.draft.points.push(finalPt.x, finalPt.y);
				return {
					stroke: { ...this.draft, points: roundPoints(this.draft.points) },
					finalSegment: {
						type: 'quad',
						from: this.lastMid,
						ctrl: this.smoothPos,
						to: finalPt,
					},
				};
			}
		}

		return {
			stroke: { ...this.draft, points: roundPoints(this.draft.points) },
		};
	}
}
