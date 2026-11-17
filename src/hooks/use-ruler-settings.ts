import { useCallback, useMemo, useState } from 'react';
import {
	DEFAULT_RULER_SETTINGS,
	RulerSettingKey,
	RulerSettings,
	SavedRulerSettings,
	mergeSavedRulerSettings,
	toggleRulerSetting,
} from '@/helpers/ruler-settings.helpers';

type RulerToggles = Record<RulerSettingKey, () => void>;

/** The ruler switches as one state: values, stable toggles, restore from saved settings and reset */
export function useRulerSettings() {
	const [values, setValues] = useState<RulerSettings>(DEFAULT_RULER_SETTINGS);

	const toggle = useCallback((key: RulerSettingKey) => {
		setValues((current) => toggleRulerSetting(current, key));
	}, []);

	// Built once, so child components receive the same callbacks on every render
	const toggles = useMemo<RulerToggles>(() => {
		return {
			visible: () => toggle('visible'),
			snap: () => toggle('snap'),
			snapItems: () => toggle('snapItems'),
			attachContent: () => toggle('attachContent'),
			showDistance: () => toggle('showDistance'),
			lockEqualDistance: () => toggle('lockEqualDistance'),
			compact: () => toggle('compact'),
		};
	}, [toggle]);

	const restore = useCallback((saved: SavedRulerSettings) => {
		setValues((current) => mergeSavedRulerSettings(current, saved));
	}, []);

	const reset = useCallback(() => {
		setValues(DEFAULT_RULER_SETTINGS);
	}, []);

	return { values, toggles, restore, reset };
}
