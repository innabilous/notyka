import { describe, expect, it } from 'vitest';
import { buildExportFileName } from '../export.helpers';

describe('buildExportFileName', () => {
	it('uses fallback name when title is missing or empty', () => {
		expect(buildExportFileName(undefined, 'png')).toBe('notyka-sheet.png');
		expect(buildExportFileName('', 'jpg')).toBe('notyka-sheet.jpg');
		expect(buildExportFileName('   ', 'pdf')).toBe('notyka-sheet.pdf');
	});

	it('sanitizes forbidden characters and spaces', () => {
		expect(buildExportFileName('Соната №1 / До-мажор: Allegro', 'png')).toBe(
			'Соната-№1-_-До-мажор_-Allegro.png',
		);
		expect(buildExportFileName('Sheet*<?>|"test', 'jpg')).toBe('Sheet_test.jpg');
	});

	it('trims leading and trailing dots or dashes', () => {
		expect(buildExportFileName('...My Notes---', 'pdf')).toBe('My-Notes.pdf');
	});

	it('preserves clean names', () => {
		expect(buildExportFileName('Etyud-op25', 'png')).toBe('Etyud-op25.png');
		expect(buildExportFileName('Ноти Баха 2026', 'jpg')).toBe('Ноти-Баха-2026.jpg');
	});
});
