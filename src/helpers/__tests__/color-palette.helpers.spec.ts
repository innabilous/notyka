import { describe, expect, it } from 'vitest';
import {
	canToggleFillTransparent,
	canToggleStrokeTransparent,
	DEFAULT_ARROW_FALLBACK_COLOR,
	getShapeTransparencyState,
	resolveArrowColor,
	TRANSPARENT_COLOR,
} from '@/helpers/color-palette.helpers';

describe('color-palette.helpers', () => {
	describe('getShapeTransparencyState', () => {
		it('allows disabling either fill or stroke when both are opaque', () => {
			const state = getShapeTransparencyState('#3b82f6', '#1d4ed8');

			expect(state.isFillTransparent).toBe(false);
			expect(state.isStrokeTransparent).toBe(false);
			expect(state.isFillTransparentDisabled).toBe(false);
			expect(state.isStrokeTransparentDisabled).toBe(false);
			expect(state.fillTransparentTooltip).toBe('Без заливки (прозоро)');
			expect(state.strokeTransparentTooltip).toBe('Без обводки (прозоро)');
		});

		it('disables turning stroke transparent when fill is already transparent', () => {
			const state = getShapeTransparencyState(TRANSPARENT_COLOR, '#10b981');

			expect(state.isFillTransparent).toBe(true);
			expect(state.isStrokeTransparent).toBe(false);
			expect(state.isFillTransparentDisabled).toBe(false);
			expect(state.isStrokeTransparentDisabled).toBe(true);
			expect(state.strokeTransparentTooltip).toBe('Фігура має мати обводку або заливку');
		});

		it('disables turning fill transparent when stroke is already transparent', () => {
			const state = getShapeTransparencyState('#ef4444', TRANSPARENT_COLOR);

			expect(state.isFillTransparent).toBe(false);
			expect(state.isStrokeTransparent).toBe(true);
			expect(state.isFillTransparentDisabled).toBe(true);
			expect(state.isStrokeTransparentDisabled).toBe(false);
			expect(state.fillTransparentTooltip).toBe('Фігура має мати обводку або заливку');
		});
	});

	describe('canToggleFillTransparent and canToggleStrokeTransparent', () => {
		it('allows toggling fill only if stroke is not transparent', () => {
			expect(canToggleFillTransparent('#10b981')).toBe(true);
			expect(canToggleFillTransparent(TRANSPARENT_COLOR)).toBe(false);
		});

		it('allows toggling stroke only if fill is not transparent', () => {
			expect(canToggleStrokeTransparent('#3b82f6')).toBe(true);
			expect(canToggleStrokeTransparent(TRANSPARENT_COLOR)).toBe(false);
		});
	});

	describe('resolveArrowColor', () => {
		it('prefers valid stroke color', () => {
			expect(resolveArrowColor('#3b82f6', '#10b981')).toBe('#3b82f6');
		});

		it('falls back to main color if stroke color is transparent or empty', () => {
			expect(resolveArrowColor(TRANSPARENT_COLOR, '#10b981')).toBe('#10b981');
			expect(resolveArrowColor('', '#10b981')).toBe('#10b981');
		});

		it('falls back to default red if both are transparent or empty', () => {
			expect(resolveArrowColor(TRANSPARENT_COLOR, TRANSPARENT_COLOR)).toBe(
				DEFAULT_ARROW_FALLBACK_COLOR,
			);
			expect(resolveArrowColor('', '')).toBe(DEFAULT_ARROW_FALLBACK_COLOR);
		});
	});
});
