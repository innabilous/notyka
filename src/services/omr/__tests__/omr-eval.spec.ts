// OMR quality report against the ground truth (skipped by default).
// Run: OMR_EVAL=1 pnpm vitest run src/services/omr/__tests__/omr-eval.spec.ts
// OMR_EVAL_VERBOSE=1 also prints the expected and recognized names of every staff that is not perfect.
// OMR_EVAL_SENS=0.2,0.8 replaces the default sensitivities (the slider goes from 0.2 to 0.8).
// OMR_EVAL_DOWNSCALE=0.5 shrinks every sheet first: a photo with fewer pixels between the staff lines.
import { it } from 'vitest';
import { ALL_SHEETS, StaffScore, loadSheet, scoreSheet } from './omr-ground-truth';

const SENSITIVITIES = process.env.OMR_EVAL_SENS?.split(',').map(Number) ?? [0.35, 0.5, 0.65];

it.runIf(process.env.OMR_EVAL)('reports the recognition quality', () => {
	const lines: string[] = [];
	const grand: StaffScore = { correct: 0, wrong: 0, missing: 0, extra: 0 };
	const downscale = Number(process.env.OMR_EVAL_DOWNSCALE ?? 1);

	for (const sheet of ALL_SHEETS) {
		for (const scale of ['file', 'app'] as const) {
			const loaded = loadSheet(sheet, scale, downscale);
			for (const sensitivity of SENSITIVITIES) {
				const { total, expected, clefsOk, details } = scoreSheet(sheet, loaded, sensitivity);
				grand.correct += total.correct;
				grand.wrong += total.wrong;
				grand.missing += total.missing;
				grand.extra += total.extra;
				lines.push(
					`${sheet.file.padEnd(26)} ${scale.padEnd(4)} ${sensitivity.toFixed(2)}  ` +
						`ok ${String(total.correct).padStart(3)}/${String(expected).padEnd(3)} ` +
						`wrong ${String(total.wrong).padStart(2)} missing ${String(total.missing).padStart(2)} ` +
						`extra ${String(total.extra).padStart(2)}  clefs ${clefsOk ? 'ok' : 'WRONG'}`,
				);
				if (process.env.OMR_EVAL_VERBOSE) lines.push(...details);
			}
		}
	}

	const predicted = grand.correct + grand.wrong + grand.extra;
	const expected = grand.correct + grand.wrong + grand.missing;
	const precision = grand.correct / Math.max(1, predicted);
	const recall = grand.correct / Math.max(1, expected);
	lines.push(
		`TOTAL ok ${grand.correct}/${expected} wrong ${grand.wrong} missing ${grand.missing} extra ${grand.extra}  ` +
			`precision ${(precision * 100).toFixed(1)}% recall ${(recall * 100).toFixed(1)}% ` +
			`F1 ${((200 * precision * recall) / Math.max(1e-9, precision + recall)).toFixed(1)}`,
	);
	console.log(lines.join('\n'));
});
