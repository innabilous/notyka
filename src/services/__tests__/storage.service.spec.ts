import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	clearAllStorage,
	deleteProject,
	getProjectsList,
	loadCurrentSession,
	loadSettings,
	saveCurrentSession,
	saveProject,
	saveSettings,
} from '@/services/storage.service';
import { EditorSettings, ProjectItem } from '@/types/storage.types';

const SETTINGS_KEY = 'notyka_editor_settings';
const DB_NAME = 'notyka_db';

interface MemoryStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

function createMemoryStorage(): MemoryStorage {
	const data = new Map<string, string>();
	return {
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => {
			data.set(key, value);
		},
		removeItem: (key) => {
			data.delete(key);
		},
	};
}

function makeProject(overrides: Partial<ProjectItem> = {}): ProjectItem {
	return {
		id: 'proj_1',
		title: 'Song',
		updatedAt: 1000,
		thumbnail: 'data:image/jpeg;base64,aaa',
		hasImage: false,
		bgDataUrl: null,
		layers: [{ type: 'stroke', id: 'base', strokes: [] }],
		erasers: [],
		history: {
			strokes: [],
			entries: [{ rulers: [], erasers: [], layers: [{ type: 'stroke', id: 'base', strokes: [] }] }],
			step: 0,
		},
		rulers: [],
		width: 1240,
		height: 1754,
		cssW: 340,
		cssH: 480,
		unitScale: 3.44,
		...overrides,
	};
}

const settings: EditorSettings = {
	currentMode: 'stamp',
	toolSizes: { select: 8, pencil: 2, stamp: 12, eraser: 24, ruler: 24 },
	toolColors: {
		pencil: { main: '#ef4444', stroke: '#000000' },
		stamp: { main: '#3b82f6', stroke: 'transparent' },
	},
	selectedNote: 'Ре',
	selectedAccidental: '♯',
	sizeLocked: false,
	noteSizes: { Ре: 14 },
	deleteBtnOn: true,
};

// Writes a record bypassing the service, to emulate corrupted data in the database
function rawPut(storeName: string, value: unknown): Promise<void> {
	return new Promise((resolve, reject) => {
		const open = indexedDB.open(DB_NAME, 1);
		open.onsuccess = () => {
			const db = open.result;
			const tx = db.transaction(storeName, 'readwrite');
			tx.objectStore(storeName).put(value);
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		};
		open.onerror = () => reject(open.error);
	});
}

beforeEach(() => {
	vi.stubGlobal('window', globalThis);
	vi.stubGlobal('indexedDB', new IDBFactory());
	vi.stubGlobal('localStorage', createMemoryStorage());
	vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('settings storage', () => {
	it('returns null when nothing is saved', () => {
		expect(loadSettings()).toBeNull();
	});

	it('round-trips saved settings', () => {
		saveSettings(settings);
		expect(loadSettings()).toEqual(settings);
	});

	it('returns null for corrupted JSON', () => {
		localStorage.setItem(SETTINGS_KEY, '{not json');
		expect(loadSettings()).toBeNull();
		expect(console.warn).toHaveBeenCalled();
	});

	it('returns null when the schema does not match', () => {
		localStorage.setItem(SETTINGS_KEY, JSON.stringify({ currentMode: 'brush' }));
		expect(loadSettings()).toBeNull();
	});

	it('does not throw when localStorage rejects writes', () => {
		vi.stubGlobal('localStorage', {
			...createMemoryStorage(),
			setItem: () => {
				throw new Error('QuotaExceededError');
			},
		});
		expect(() => saveSettings(settings)).not.toThrow();
		expect(console.warn).toHaveBeenCalled();
	});

	it('is a no-op without a browser window', () => {
		vi.stubGlobal('window', undefined);
		expect(() => saveSettings(settings)).not.toThrow();
		expect(loadSettings()).toBeNull();
	});
});

describe('current session', () => {
	it('returns null for an empty database', async () => {
		expect(await loadCurrentSession()).toBeNull();
	});

	it('stores the session under the fixed "current" id', async () => {
		const project = makeProject();
		await saveCurrentSession(project);
		expect(await loadCurrentSession()).toEqual({ ...project, id: 'current' });
	});

	it('overwrites the previous session', async () => {
		await saveCurrentSession(makeProject({ title: 'First' }));
		await saveCurrentSession(makeProject({ title: 'Second' }));
		expect((await loadCurrentSession())?.title).toBe('Second');
	});

	it('returns null when the stored session fails validation', async () => {
		await saveCurrentSession(makeProject());
		await rawPut('session', { id: 'current', title: 42 });
		expect(await loadCurrentSession()).toBeNull();
	});
});

describe('projects', () => {
	it('returns an empty list for an empty database', async () => {
		expect(await getProjectsList()).toEqual([]);
	});

	it('round-trips a project', async () => {
		const project = makeProject();
		await saveProject(project);
		expect(await getProjectsList()).toEqual([project]);
	});

	it('sorts projects by update time, newest first', async () => {
		await saveProject(makeProject({ id: 'old', updatedAt: 100 }));
		await saveProject(makeProject({ id: 'new', updatedAt: 300 }));
		await saveProject(makeProject({ id: 'mid', updatedAt: 200 }));
		const ids = (await getProjectsList()).map((p) => p.id);
		expect(ids).toEqual(['new', 'mid', 'old']);
	});

	it('replaces a project saved with the same id', async () => {
		await saveProject(makeProject({ title: 'Draft', updatedAt: 100 }));
		await saveProject(makeProject({ title: 'Final', updatedAt: 200 }));
		const list = await getProjectsList();
		expect(list).toHaveLength(1);
		expect(list[0].title).toBe('Final');
	});

	it('skips records that fail validation', async () => {
		await saveProject(makeProject({ id: 'valid', updatedAt: 100 }));
		await rawPut('projects', { id: 'broken', updatedAt: 200, title: 123 });
		const ids = (await getProjectsList()).map((p) => p.id);
		expect(ids).toEqual(['valid']);
	});

	it('deletes a project and ignores unknown ids', async () => {
		await saveProject(makeProject({ id: 'a', updatedAt: 100 }));
		await saveProject(makeProject({ id: 'b', updatedAt: 200 }));
		await deleteProject('a');
		await expect(deleteProject('missing')).resolves.toBeUndefined();
		expect((await getProjectsList()).map((p) => p.id)).toEqual(['b']);
	});
});

describe('clearAllStorage', () => {
	it('removes settings, projects and the current session', async () => {
		saveSettings(settings);
		await saveProject(makeProject());
		await saveCurrentSession(makeProject());

		await clearAllStorage();

		expect(loadSettings()).toBeNull();
		expect(await getProjectsList()).toEqual([]);
		expect(await loadCurrentSession()).toBeNull();
	});

	it('works on an empty database', async () => {
		await expect(clearAllStorage()).resolves.toBeUndefined();
	});
});

describe('unsupported environment', () => {
	it('rejects database operations when IndexedDB is unavailable', async () => {
		vi.stubGlobal('indexedDB', undefined);
		await expect(getProjectsList()).rejects.toThrow('IndexedDB not supported');
		await expect(saveProject(makeProject())).rejects.toThrow('IndexedDB not supported');
	});
});
