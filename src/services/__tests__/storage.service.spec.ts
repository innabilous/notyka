import { IDBVersionChangeEvent, IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	clearAllStorage,
	clearSettings,
	deleteProject,
	getProjectsList,
	loadCurrentSession,
	loadProject,
	loadSettings,
	readProjectsList,
	readSettings,
	renameProject,
	saveProject,
	saveProjectAsCurrent,
	saveSettings,
	setCurrentProject,
} from '@/services/storage.service';
import { toProjectMeta } from '@/helpers/project.helpers';
import { EditorSettings, ProjectItem } from '@/types/storage.types';
import { SETTINGS_VERSION } from '@/constants/app.constants';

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
			entries: [
				{ rulers: [], erasers: [], layers: [{ type: 'stroke', id: 'base', strokes: [] }] },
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
		...overrides,
	};
}

const settings: EditorSettings = {
	settingsVersion: SETTINGS_VERSION,
	currentMode: 'stamp',
	selectRectEnabled: false,
	selectIntersectEnabled: false,
	eraserMode: 'category',
	toolSizes: { select: 8, pencil: 2, stamp: 12, eraser: 24, ruler: 24 },
	toolColors: {
		pencil: { main: '#ef4444', stroke: '#000000' },
		stamp: { main: '#3b82f6', stroke: 'transparent' },
	},
	selectedNote: 'Ре',
	selectedAccidental: '♯',
	sizeLocked: false,
	noteSizes: { Ре: 14 },
	selectedShape: 'arrow',
	shapeSizes: { rect: 2, circle: 3, arrow: 4 },
	shapeColors: {
		rect: { main: 'transparent', stroke: '#ef4444' },
		circle: { main: '#3b82f6', stroke: '#000000' },
		arrow: { main: '#ef4444', stroke: '#ef4444' },
	},
	selectedCount: '3',
	selectedCustom: 'rit.',
	drawDuplicateMode: true,
	customInterface: null,
};

// Reads a record bypassing the service
function rawGet(storeName: string, key: string): Promise<unknown> {
	return new Promise((resolve, reject) => {
		const open = indexedDB.open(DB_NAME, 2);
		open.onsuccess = () => {
			const db = open.result;
			const req = db.transaction(storeName, 'readonly').objectStore(storeName).get(key);
			req.onsuccess = () => {
				db.close();
				resolve(req.result);
			};
			req.onerror = () => reject(req.error);
		};
		open.onerror = () => reject(open.error);
	});
}

// Writes a record bypassing the service, to emulate corrupted data in the database
function rawPut(storeName: string, value: unknown): Promise<void> {
	return new Promise((resolve, reject) => {
		const open = indexedDB.open(DB_NAME, 2);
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
		localStorage.setItem(
			SETTINGS_KEY,
			JSON.stringify({ settingsVersion: SETTINGS_VERSION, currentMode: 'brush' }),
		);
		expect(loadSettings()).toBeNull();
	});

	it('tells apart a first start from broken settings', () => {
		expect(readSettings()).toEqual({ status: 'missing' });

		localStorage.setItem(SETTINGS_KEY, '{not json');
		expect(readSettings()).toEqual({ status: 'invalid' });

		localStorage.setItem(
			SETTINGS_KEY,
			JSON.stringify({ settingsVersion: SETTINGS_VERSION, currentMode: 'brush' }),
		);
		expect(readSettings()).toEqual({ status: 'invalid' });

		saveSettings(settings);
		expect(readSettings()).toEqual({ status: 'loaded', settings });
	});

	it('reports settings of another version as outdated, not broken', () => {
		localStorage.setItem(
			SETTINGS_KEY,
			JSON.stringify({ ...settings, settingsVersion: SETTINGS_VERSION - 1 }),
		);
		expect(readSettings()).toEqual({ status: 'outdated' });

		// Saved before versioning existed
		const unversioned: Record<string, unknown> = { ...settings };
		delete unversioned.settingsVersion;
		localStorage.setItem(SETTINGS_KEY, JSON.stringify(unversioned));
		expect(readSettings()).toEqual({ status: 'outdated' });
	});

	it('does not remove the broken record by itself', () => {
		localStorage.setItem(SETTINGS_KEY, '{not json');
		readSettings();
		expect(localStorage.getItem(SETTINGS_KEY)).toBe('{not json');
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

	it('saves the project and makes it the current session', async () => {
		const project = makeProject();
		await saveProjectAsCurrent(project);
		expect(await loadCurrentSession()).toEqual(project);
		expect(await getProjectsList()).toEqual([toProjectMeta(project)]);
	});

	it('stores only a pointer in the session store, not a second copy of the project', async () => {
		await saveProjectAsCurrent(makeProject({ id: 'proj_7' }));
		expect(await rawGet('session', 'current')).toEqual({ id: 'current', projectId: 'proj_7' });
	});

	it('overwrites the previous session and updates the saved project in place', async () => {
		await saveProjectAsCurrent(makeProject({ title: 'First' }));
		await saveProjectAsCurrent(makeProject({ title: 'Second' }));
		expect((await loadCurrentSession())?.title).toBe('Second');
		expect(await getProjectsList()).toHaveLength(1);
	});

	it('switches the session to another saved project', async () => {
		await saveProject(makeProject({ id: 'a', title: 'A', updatedAt: 100 }));
		await saveProjectAsCurrent(makeProject({ id: 'b', title: 'B', updatedAt: 200 }));
		await setCurrentProject('a');
		expect((await loadCurrentSession())?.title).toBe('A');
	});

	it('returns null when the current project was deleted', async () => {
		await saveProjectAsCurrent(makeProject({ id: 'gone' }));
		await deleteProject('gone');
		expect(await loadCurrentSession()).toBeNull();
	});

	it('returns null when the pointer targets a project that was never saved', async () => {
		await setCurrentProject('missing');
		expect(await loadCurrentSession()).toBeNull();
	});

	it('returns null when the stored project fails validation', async () => {
		await getProjectsList(); // creates the stores first
		await rawPut('projects', { id: 'broken', title: 42 });
		await setCurrentProject('broken');
		expect(await loadCurrentSession()).toBeNull();
	});

	it('returns null for a malformed pointer', async () => {
		await saveProjectAsCurrent(makeProject());
		await rawPut('session', { id: 'current', title: 'old full copy' });
		expect(await loadCurrentSession()).toBeNull();
	});
});

describe('connection', () => {
	it('opens the database once and reuses the connection', async () => {
		const factory = new IDBFactory();
		const open = vi.spyOn(factory, 'open');
		vi.stubGlobal('indexedDB', factory);

		await saveProjectAsCurrent(makeProject());
		await loadCurrentSession();
		await getProjectsList();
		await deleteProject('proj_1');

		expect(open).toHaveBeenCalledTimes(1);
	});

	it('uses the new database when the browser factory changes', async () => {
		await saveProjectAsCurrent(makeProject());
		vi.stubGlobal('indexedDB', new IDBFactory());
		expect(await getProjectsList()).toEqual([]);
	});

	it('reopens after another tab upgrades the database', async () => {
		const factory = new IDBFactory();
		const open = vi.spyOn(factory, 'open');
		vi.stubGlobal('indexedDB', factory);

		await saveProject(makeProject());
		const db = open.mock.results[0].value.result;
		db.dispatchEvent(new IDBVersionChangeEvent('versionchange'));

		expect(await getProjectsList()).toHaveLength(1);
		expect(open).toHaveBeenCalledTimes(2);
	});
});

describe('project limit', () => {
	async function fill(count: number): Promise<void> {
		for (let i = 0; i < count; i++) {
			await saveProject(makeProject({ id: `p${i}`, updatedAt: 1000 + i }));
		}
	}

	it('deletes nothing while the history has room', async () => {
		await fill(3);
		expect(await saveProjectAsCurrent(makeProject({ id: 'new', updatedAt: 5000 }))).toBe(0);
		expect(await getProjectsList()).toHaveLength(4);
	});

	it('deletes the oldest project when a new one goes over the limit, in the same save', async () => {
		await fill(50);

		const evicted = await saveProjectAsCurrent(makeProject({ id: 'new', updatedAt: 5000 }));

		expect(evicted).toBe(1);
		const ids = (await getProjectsList()).map((p) => p.id);
		expect(ids).toHaveLength(50);
		expect(ids).toContain('new');
		expect(ids).not.toContain('p0');
		expect(ids).toContain('p1');
		expect((await loadCurrentSession())?.id).toBe('new');
	});

	it('does not delete anything when an existing project is saved again at the limit', async () => {
		await fill(50);

		const evicted = await saveProjectAsCurrent(makeProject({ id: 'p0', updatedAt: 9000 }));

		expect(evicted).toBe(0);
		expect(await getProjectsList()).toHaveLength(50);
	});

	it('never deletes the project that was just saved, even when it is the oldest', async () => {
		await fill(50);

		const evicted = await saveProjectAsCurrent(makeProject({ id: 'old', updatedAt: 1 }));

		expect(evicted).toBe(1);
		const ids = (await getProjectsList()).map((p) => p.id);
		expect(ids).toContain('old');
		expect(ids).not.toContain('p0');
		expect((await loadCurrentSession())?.id).toBe('old');
	});

	it('brings an oversized history back to the limit', async () => {
		await fill(53);

		expect(await saveProjectAsCurrent(makeProject({ id: 'new', updatedAt: 5000 }))).toBe(4);
		expect(await getProjectsList()).toHaveLength(50);
	});
});

describe('readProjectsList', () => {
	it('counts nothing skipped when every record is valid', async () => {
		const project = makeProject();
		await saveProject(project);
		expect(await readProjectsList()).toEqual({ projects: [toProjectMeta(project)], skipped: 0 });
	});

	it('counts records that fail validation instead of dropping them silently', async () => {
		await saveProject(makeProject({ id: 'good', updatedAt: 2000 }));
		await rawPut('project-meta', { id: 'broken-1', updatedAt: 1500 });
		await rawPut('project-meta', { id: 'broken-2', updatedAt: 1000, title: 5 });

		const result = await readProjectsList();

		expect(result.projects.map((p) => p.id)).toEqual(['good']);
		expect(result.skipped).toBe(2);
	});

	it('is what getProjectsList returns the projects of', async () => {
		await saveProject(makeProject({ id: 'a' }));
		await rawPut('project-meta', { id: 'broken', updatedAt: 1 });
		expect((await getProjectsList()).map((p) => p.id)).toEqual(['a']);
	});
});

describe('projects', () => {
	it('returns an empty list for an empty database', async () => {
		expect(await getProjectsList()).toEqual([]);
	});

	it('round-trips a project', async () => {
		const project = makeProject();
		await saveProject(project);
		expect(await getProjectsList()).toEqual([toProjectMeta(project)]);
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
		await rawPut('project-meta', { id: 'broken', updatedAt: 200, title: 123 });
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

describe('light list and heavy bodies', () => {
	it('lists only light records, without strokes, history or background', async () => {
		await saveProject(makeProject({ id: 'a', bgDataUrl: 'data:image/png;base64,AAAA' }));

		const [item] = await getProjectsList();

		expect(Object.keys(item).sort()).toEqual([
			'hasImage',
			'id',
			'stampCount',
			'thumbnail',
			'title',
			'updatedAt',
		]);
	});

	it('counts stamps for the list at save time', async () => {
		const stamp = {
			type: 'stamp' as const,
			id: 's1',
			stamp: {
				id: 's1',
				x: 0,
				y: 0,
				size: 10,
				text: 'До',
				mainColor: '#000',
				strokeColor: '#fff',
			},
		};
		const base = makeProject();
		await saveProject({ ...base, layers: [...base.layers, stamp, { ...stamp, id: 's2' }] });

		expect((await getProjectsList())[0].stampCount).toBe(2);
	});

	it('loads the whole project by id', async () => {
		const project = makeProject({ id: 'full' });
		await saveProject(project);
		expect(await loadProject('full')).toEqual(project);
	});

	it('returns null for an unknown or invalid project', async () => {
		expect(await loadProject('missing')).toBeNull();
		await rawPut('projects', { id: 'broken', title: 42 });
		expect(await loadProject('broken')).toBeNull();
	});

	it('keeps the list in step with the body when a project is saved again', async () => {
		await saveProject(makeProject({ id: 'a', title: 'First', updatedAt: 100 }));
		await saveProject(makeProject({ id: 'a', title: 'Second', updatedAt: 200 }));

		expect((await getProjectsList()).map((p) => p.title)).toEqual(['Second']);
		expect((await loadProject('a'))?.title).toBe('Second');
	});

	it('deletes the body together with the list record', async () => {
		await saveProject(makeProject({ id: 'a' }));
		await deleteProject('a');
		expect(await rawGet('projects', 'a')).toBeUndefined();
		expect(await rawGet('project-meta', 'a')).toBeUndefined();
	});

	it('renames project title across project and meta stores', async () => {
		await saveProject(makeProject({ id: 'proj_rename', title: 'Old Title' }));
		const ok = await renameProject('proj_rename', 'New Title');
		expect(ok).toBe(true);

		const updatedProject = await loadProject('proj_rename');
		expect(updatedProject?.title).toBe('New Title');

		const list = await getProjectsList();
		expect(list.find((p) => p.id === 'proj_rename')?.title).toBe('New Title');
	});

	it('ignores rename with empty or whitespace title or non-existent id', async () => {
		await saveProject(makeProject({ id: 'proj_stay', title: 'Stay' }));
		expect(await renameProject('proj_stay', '   ')).toBe(false);
		expect(await renameProject('missing', 'Valid')).toBe(false);
	});

	it('removes bodies of evicted projects too', async () => {
		for (let i = 0; i < 50; i++) {
			await saveProject(makeProject({ id: `p${i}`, updatedAt: 1000 + i }));
		}
		await saveProjectAsCurrent(makeProject({ id: 'new', updatedAt: 5000 }));

		expect(await rawGet('projects', 'p0')).toBeUndefined();
		expect(await rawGet('project-meta', 'p0')).toBeUndefined();
		expect(await rawGet('projects', 'new')).toBeDefined();
	});

	it('clears both stores', async () => {
		await saveProjectAsCurrent(makeProject());
		await clearAllStorage();
		expect(await rawGet('projects', 'proj_1')).toBeUndefined();
		expect(await rawGet('project-meta', 'proj_1')).toBeUndefined();
	});
});

describe('upgrade from version 1', () => {
	it('recreates the stores empty instead of migrating the old data', async () => {
		await new Promise<void>((resolve, reject) => {
			const open = indexedDB.open(DB_NAME, 1);
			open.onupgradeneeded = () => {
				const db = open.result;
				db.createObjectStore('projects', { keyPath: 'id' }).put({ id: 'old', title: 'Old' });
				db.createObjectStore('session', { keyPath: 'id' });
			};
			open.onsuccess = () => {
				open.result.close();
				resolve();
			};
			open.onerror = () => reject(open.error);
		});

		expect(await getProjectsList()).toEqual([]);
		expect(await loadProject('old')).toBeNull();
		await saveProject(makeProject({ id: 'new' }));
		expect((await getProjectsList()).map((p) => p.id)).toEqual(['new']);
	});
});

describe('clearSettings', () => {
	it('removes saved settings only', async () => {
		saveSettings(settings);
		await saveProjectAsCurrent(makeProject());

		clearSettings();

		expect(loadSettings()).toBeNull();
		expect(await getProjectsList()).toHaveLength(1);
	});

	it('does nothing when there are no settings', () => {
		expect(() => clearSettings()).not.toThrow();
	});

	it('does not throw when localStorage refuses the removal', () => {
		vi.stubGlobal('localStorage', {
			...createMemoryStorage(),
			removeItem: () => {
				throw new Error('blocked');
			},
		});

		expect(() => clearSettings()).not.toThrow();
		expect(console.warn).toHaveBeenCalled();
	});
});

describe('clearAllStorage', () => {
	it('removes settings, projects and the current session', async () => {
		saveSettings(settings);
		await saveProjectAsCurrent(makeProject());

		await clearAllStorage();

		expect(loadSettings()).toBeNull();
		expect(await getProjectsList()).toEqual([]);
		expect(await loadCurrentSession()).toBeNull();
	});

	it('works on an empty database', async () => {
		await expect(clearAllStorage()).resolves.toBeUndefined();
	});
});

describe('storage quota and concurrency', () => {
	it('rejects saveProject when storage quota is exceeded', async () => {
		const originalPut = IDBObjectStore.prototype.put;
		const quotaError = new DOMException('The quota has been exceeded.', 'QuotaExceededError');

		vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
			this: IDBObjectStore,
			value: unknown,
			key?: IDBValidKey,
		) {
			if (this.name === 'projects') {
				throw quotaError;
			}
			return originalPut.call(this, value, key);
		});

		try {
			await expect(saveProject(makeProject({ id: 'huge' }))).rejects.toThrow(
				'The quota has been exceeded.',
			);
		} finally {
			vi.restoreAllMocks();
		}
	});

	it('handles concurrent saveProjectAsCurrent operations safely', async () => {
		const p1 = makeProject({ id: 'p1', title: 'First', updatedAt: 100 });
		const p2 = makeProject({ id: 'p2', title: 'Second', updatedAt: 200 });

		await Promise.all([saveProjectAsCurrent(p1), saveProjectAsCurrent(p2)]);

		const list = await getProjectsList();
		const ids = list.map((p) => p.id);
		expect(ids).toContain('p1');
		expect(ids).toContain('p2');

		const current = await loadCurrentSession();
		expect(current).not.toBeNull();
		expect(['p1', 'p2']).toContain(current?.id);
	});
});

describe('unsupported environment', () => {
	it('rejects database operations when IndexedDB is unavailable', async () => {
		vi.stubGlobal('indexedDB', undefined);
		await expect(getProjectsList()).rejects.toThrow('IndexedDB not supported');
		await expect(saveProject(makeProject())).rejects.toThrow('IndexedDB not supported');
	});
});
