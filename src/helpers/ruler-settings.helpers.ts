import { EditorSettings } from '@/types/storage.types';

export interface RulerSettings {
	visible: boolean;
	snap: boolean;
	snapItems: boolean;
	attachContent: boolean;
	showDistance: boolean;
	lockEqualDistance: boolean;
	// Compact ruler controls in the top toolbar instead of the bottom panel
	compact: boolean;
}

export type RulerSettingKey = keyof RulerSettings;

export const DEFAULT_RULER_SETTINGS: RulerSettings = {
	visible: true,
	snap: true,
	// Snap stamps to the items on other rulers
	snapItems: true,
	// Move the stamps attached to a ruler together with it
	attachContent: true,
	showDistance: false,
	lockEqualDistance: false,
	compact: false,
};

export function toggleRulerSetting(settings: RulerSettings, key: RulerSettingKey): RulerSettings {
	return { ...settings, [key]: !settings[key] };
}

export type SavedRulerSettings = Pick<
	EditorSettings,
	| 'rulersVisible'
	| 'rulersSnap'
	| 'rulersSnapItems'
	| 'rulersAttachContent'
	| 'rulersShowDistance'
	| 'rulersLockEqualDistance'
	| 'compactRulers'
>;

/** Takes the saved values that are present and keeps the current ones for the rest */
export function mergeSavedRulerSettings(
	current: RulerSettings,
	saved: SavedRulerSettings,
): RulerSettings {
	return {
		visible: saved.rulersVisible ?? current.visible,
		snap: saved.rulersSnap ?? current.snap,
		snapItems: saved.rulersSnapItems ?? current.snapItems,
		attachContent: saved.rulersAttachContent ?? current.attachContent,
		showDistance: saved.rulersShowDistance ?? current.showDistance,
		lockEqualDistance: saved.rulersLockEqualDistance ?? current.lockEqualDistance,
		compact: saved.compactRulers ?? current.compact,
	};
}

export function toSavedRulerSettings(settings: RulerSettings): Required<SavedRulerSettings> {
	return {
		rulersVisible: settings.visible,
		rulersSnap: settings.snap,
		rulersSnapItems: settings.snapItems,
		rulersAttachContent: settings.attachContent,
		rulersShowDistance: settings.showDistance,
		rulersLockEqualDistance: settings.lockEqualDistance,
		compactRulers: settings.compact,
	};
}
