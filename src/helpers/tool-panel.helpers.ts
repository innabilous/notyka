import { ToolMode } from '@/types/editor.types';

/** Whether the tool has a panel above the toolbar that a second tap can hide */
export function hasToolPanel(mode: ToolMode, compactRulers: boolean): boolean {
	if (mode === 'pencil') return false;
	//! Компактні лінійки живуть у верхній панелі, яка не ховається
	if (mode === 'ruler') return !compactRulers;
	return true;
}
