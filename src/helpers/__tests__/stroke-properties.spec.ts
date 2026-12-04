import { describe, expect, it } from 'vitest';
import { getStrokeShape, mergeStrokeSequence, roundPoints } from '@/helpers/stroke.helpers';
import { ProjectItemSchema } from '@/schemas/project.schema';
import { StrokeItem } from '@/types/editor.types';
import { ProjectItem } from '@/types/storage.types';

//! Властивісні тести (Property-based tests / invariants) для Task 105 (T-15)

function pseudoRandom(seed: number): () => number {
	let s = seed;
	return () => {
		s = (s * 16807 + 12345) % 2147483647;
		return (s - 1) / 2147483646;
	};
}

function makeStroke(
	id: string,
	kind: 'pencil' | 'eraser',
	seq: number,
	points: number[],
): StrokeItem {
	return {
		id,
		kind,
		color: kind === 'pencil' ? '#000000' : '',
		width: 4,
		points,
		seq,
	};
}

describe('T-15: Property-based invariants', () => {
	describe('roundPoints idempotence and precision invariants', () => {
		it('is strictly idempotent: roundPoints(roundPoints(pts)) === roundPoints(pts)', () => {
			const rng = pseudoRandom(42);

			for (let run = 0; run < 100; run++) {
				const length = Math.floor(rng() * 50) * 2;
				const rawPoints: number[] = [];
				for (let i = 0; i < length; i++) {
					rawPoints.push((rng() - 0.5) * 2000);
				}

				const once = roundPoints(rawPoints);
				const twice = roundPoints(once);

				expect(twice).toEqual(once);
				expect(once.length).toBe(rawPoints.length);

				for (const val of once) {
					// Every coordinate has at most 1 decimal digit
					const multiplied = Math.round(val * 10);
					expect(multiplied / 10).toBe(val);
				}
			}
		});
	});

	describe('mergeStrokeSequence ordering and eraser invariants', () => {
		it('preserves strictly non-decreasing sequence order across any generated inputs', () => {
			const rng = pseudoRandom(1337);

			for (let run = 0; run < 100; run++) {
				const pencilCount = Math.floor(rng() * 10) + 1;
				const eraserCount = Math.floor(rng() * 10);

				const pencils: StrokeItem[] = [];
				for (let i = 0; i < pencilCount; i++) {
					const seq = Math.floor(rng() * 1000);
					pencils.push(makeStroke(`p_${run}_${i}`, 'pencil', seq, [0, 0, 10, 10]));
				}
				pencils.sort((a, b) => a.seq - b.seq);

				const erasers: StrokeItem[] = [];
				for (let i = 0; i < eraserCount; i++) {
					const seq = Math.floor(rng() * 1000);
					erasers.push(makeStroke(`e_${run}_${i}`, 'eraser', seq, [0, 0, 10, 10]));
				}
				erasers.sort((a, b) => a.seq - b.seq);

				const merged = mergeStrokeSequence(pencils, erasers);

				// Invariant 1: Merged sequence numbers are non-decreasing
				for (let i = 0; i < merged.length - 1; i++) {
					const current = merged[i];
					const next = merged[i + 1];
					if (current && next) {
						expect(current.seq).toBeLessThanOrEqual(next.seq);
					}
				}

				// Invariant 2: All pencil strokes are retained in order
				const mergedPencils = merged.filter((s) => s.kind === 'pencil');
				expect(mergedPencils.map((s) => s.id)).toEqual(pencils.map((s) => s.id));

				// Invariant 3: No eraser appears before the first pencil stroke
				const firstPencil = pencils[0];
				if (firstPencil) {
					const firstStroke = merged[0];
					if (firstStroke) {
						expect(firstStroke.seq).toBeGreaterThanOrEqual(firstPencil.seq);
					}
				}
			}
		});

		it('returns empty sequence when layer has no pencil strokes', () => {
			const erasers = [makeStroke('e1', 'eraser', 10, [0, 0, 5, 5])];
			expect(mergeStrokeSequence([], erasers)).toEqual([]);
		});
	});

	describe('getStrokeShape geometric invariants', () => {
		it('reduces all identical point sequences to a single dot', () => {
			const rng = pseudoRandom(999);

			for (let run = 0; run < 50; run++) {
				const x = Math.floor(rng() * 500);
				const y = Math.floor(rng() * 500);
				const repetitions = Math.floor(rng() * 10) + 1;

				const points: number[] = [];
				for (let i = 0; i < repetitions; i++) {
					points.push(x, y);
				}

				const shape = getStrokeShape(makeStroke('dot_test', 'pencil', 1, points));
				expect(shape).toEqual({ type: 'dot', x, y });
			}
		});

		it('produces N-1 curve commands for pencil strokes with distinct points', () => {
			const rng = pseudoRandom(777);

			for (let run = 0; run < 50; run++) {
				const pointCount = Math.floor(rng() * 10) + 2; // at least 2 points
				const points: number[] = [];
				for (let i = 0; i < pointCount; i++) {
					// Ensure distinct coordinates
					points.push(i * 20 + Math.floor(rng() * 5), i * 20 + Math.floor(rng() * 5));
				}

				const shape = getStrokeShape(makeStroke('path_test', 'pencil', 1, points));
				expect(shape).not.toBeNull();
				if (shape && shape.type === 'path') {
					expect(shape.commands[0]?.op).toBe('M');
					// The remaining commands are quadratic curves
					const curves = shape.commands.slice(1);
					expect(curves.every((c) => c.op === 'Q')).toBe(true);
					expect(curves.length).toBe(pointCount - 1);
				}
			}
		});
	});

	describe('ProjectItem schema serialization round-trip', () => {
		it('preserves complete project structure across JSON serialization and Zod parsing', () => {
			const rng = pseudoRandom(2026);

			for (let run = 0; run < 20; run++) {
				const strokeCount = Math.floor(rng() * 5) + 1;
				const strokes: StrokeItem[] = [];
				for (let s = 0; s < strokeCount; s++) {
					strokes.push(
						makeStroke(`s_${run}_${s}`, 'pencil', s * 10, [
							Math.floor(rng() * 100),
							Math.floor(rng() * 100),
							Math.floor(rng() * 200),
							Math.floor(rng() * 200),
						]),
					);
				}

				const strokeIndices = strokes.map((_, idx) => idx);
				const sampleProject: ProjectItem = {
					id: `project_${run}`,
					title: `Song Project ${run}`,
					updatedAt: 1700000000000 + run * 1000,
					thumbnail: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
					hasImage: false,
					bgDataUrl: null,
					layers: [{ type: 'stroke', id: 'base', strokes }],
					erasers: [],
					history: {
						strokes,
						entries: [
							{
								rulers: [],
								erasers: [],
								layers: [{ type: 'stroke', id: 'base', strokes: strokeIndices }],
							},
						],
						step: 0,
					},
					rulers: [],
					width: 1240,
					height: 1754,
					cssW: 340,
					cssH: 480,
					unitScale: 3.44,
					sourceScale: 1,
				};

				const jsonString = JSON.stringify(sampleProject);
				const deserialized: unknown = JSON.parse(jsonString);
				const parseResult = ProjectItemSchema.safeParse(deserialized);

				expect(parseResult.success).toBe(true);
				if (parseResult.success) {
					expect(parseResult.data).toEqual(sampleProject);
				}
			}
		});
	});
});
