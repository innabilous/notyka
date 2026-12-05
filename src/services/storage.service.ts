import { EditorSettings, ProjectItem, ProjectMeta } from '@/types/storage.types';
import { z } from 'zod';
import { EditorSettingsSchema } from '@/schemas/editor-settings.schema';
import { SETTINGS_VERSION } from '@/constants/app.constants';
import { ProjectItemSchema, ProjectMetaSchema } from '@/schemas/project.schema';
import { toProjectMeta } from '@/helpers/project.helpers';
import { ProjectKey, selectProjectsToEvict } from '@/helpers/project-limit.helpers';

const SETTINGS_KEY = 'notyka_editor_settings';
const DB_NAME = 'notyka_db';
//! Версія 2: список проєктів читає лише легкі записи з `project-meta`. Старі сховища v1 не мігруються
//! (застосунок ще не випущений) — вони перестворюються порожніми
const DB_VERSION = 2;
const STORE_PROJECTS = 'projects';
const STORE_META = 'project-meta';
const STORE_SESSION = 'session';

export function saveSettings(settings: EditorSettings): void {
	if (typeof window === 'undefined') return;
	try {
		localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
	} catch (e) {
		console.warn('Failed to save settings to localStorage:', e);
	}
}

const TOUR_SEEN_KEY = 'notyka_tour_seen';

/** Whether the first-run tour was already shown (finished or skipped) */
export function readTourSeen(): boolean {
	if (typeof window === 'undefined') return true;
	try {
		return localStorage.getItem(TOUR_SEEN_KEY) === '1';
	} catch {
		// Storage unavailable: do not pester with the tour on every start
		return true;
	}
}

export function saveTourSeen(): void {
	if (typeof window === 'undefined') return;
	try {
		localStorage.setItem(TOUR_SEEN_KEY, '1');
	} catch (e) {
		console.warn('Failed to save the tour flag to localStorage:', e);
	}
}

function clearTourSeen(): void {
	try {
		localStorage.removeItem(TOUR_SEEN_KEY);
	} catch (e) {
		console.warn('Failed to clear the tour flag in localStorage:', e);
	}
}

export function clearSettings(): void {
	if (typeof window === 'undefined') return;
	try {
		localStorage.removeItem(SETTINGS_KEY);
	} catch (e) {
		console.warn('Failed to clear settings in localStorage:', e);
	}
}

/**
 * - `loaded`: valid settings were found
 * - `missing`: nothing saved yet (first start) or storage unavailable
 * - `invalid`: something is saved but unreadable (broken JSON or a failed schema check)
 * - `outdated`: saved by an older settings version (see `SETTINGS_VERSION`)
 */
export type SettingsLoad =
	| { status: 'loaded'; settings: EditorSettings }
	| { status: 'missing' }
	| { status: 'invalid' }
	| { status: 'outdated' };

const SettingsVersionSchema = z.object({ settingsVersion: z.number() });

export function readSettings(): SettingsLoad {
	if (typeof window === 'undefined') return { status: 'missing' };
	try {
		const raw = localStorage.getItem(SETTINGS_KEY);
		if (!raw) return { status: 'missing' };
		const parsed: unknown = JSON.parse(raw);
		//! Версію перевіряємо до схеми: старі налаштування — це оновлення, а не пошкодження (191)
		const version = SettingsVersionSchema.safeParse(parsed);
		if (!version.success || version.data.settingsVersion !== SETTINGS_VERSION) {
			return { status: 'outdated' };
		}
		const result = EditorSettingsSchema.safeParse(parsed);
		if (result.success) {
			return { status: 'loaded', settings: result.data };
		}
		console.warn('Invalid settings schema in localStorage, using defaults');
		return { status: 'invalid' };
	} catch (e) {
		console.warn('Failed to load settings from localStorage:', e);
		return { status: 'invalid' };
	}
}

export function loadSettings(): EditorSettings | null {
	const load = readSettings();
	return load.status === 'loaded' ? load.settings : null;
}

const SESSION_KEY = 'current';

// The session store only remembers which project was open; the project itself lives in one place
interface SessionPointer {
	id: typeof SESSION_KEY;
	projectId: string;
}

function isSessionPointer(value: unknown): value is SessionPointer {
	return (
		typeof value === 'object' &&
		value !== null &&
		'projectId' in value &&
		typeof value.projectId === 'string'
	);
}

// One connection is reused for all operations; it is reopened if the browser closes it
let cachedConnection: { factory: IDBFactory; promise: Promise<IDBDatabase> } | null = null;

function openDB(): Promise<IDBDatabase> {
	if (typeof window === 'undefined' || !window.indexedDB) {
		return Promise.reject(new Error('IndexedDB not supported'));
	}

	const factory = window.indexedDB;
	if (cachedConnection && cachedConnection.factory === factory) {
		return cachedConnection.promise;
	}

	const promise = new Promise<IDBDatabase>((resolve, reject) => {
		const request = factory.open(DB_NAME, DB_VERSION);

		request.onupgradeneeded = (event) => {
			const db = request.result;
			if (event.oldVersion > 0 && event.oldVersion < 2) {
				for (const name of [STORE_PROJECTS, STORE_SESSION]) {
					if (db.objectStoreNames.contains(name)) db.deleteObjectStore(name);
				}
			}
			if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
				db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
			}
			if (!db.objectStoreNames.contains(STORE_META)) {
				const store = db.createObjectStore(STORE_META, { keyPath: 'id' });
				store.createIndex('updatedAt', 'updatedAt', { unique: false });
			}
			if (!db.objectStoreNames.contains(STORE_SESSION)) {
				db.createObjectStore(STORE_SESSION, { keyPath: 'id' });
			}
		};

		request.onsuccess = () => {
			const db = request.result;
			const forget = () => {
				if (cachedConnection?.promise === promise) cachedConnection = null;
			};
			// Another tab upgrades the database, or the browser drops the connection
			db.onversionchange = () => {
				db.close();
				forget();
			};
			db.onclose = forget;
			resolve(db);
		};
		request.onerror = () => reject(request.error);
		request.onblocked = () => reject(new Error('IndexedDB is blocked by another connection'));
	});

	cachedConnection = { factory, promise };
	promise.catch(() => {
		if (cachedConnection?.promise === promise) cachedConnection = null;
	});
	return promise;
}

/** Runs the work in one transaction and resolves when it is committed, so writes are atomic */
async function runTransaction<T>(
	stores: string | string[],
	mode: IDBTransactionMode,
	work: (tx: IDBTransaction, setResult: (value: T) => void) => void,
): Promise<T | undefined> {
	const db = await openDB();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(stores, mode);
		let result: T | undefined;
		tx.oncomplete = () => resolve(result);
		tx.onerror = () => reject(tx.error);
		tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
		work(tx, (value) => {
			result = value;
		});
	});
}

/**
 * Saves the project and makes it the current one. The body and the light list record are written
 * together; when that pushes the history over the limit, the least recently updated projects are
 * deleted from both stores in the same transaction.
 * Resolves with the number of deleted projects.
 */
export async function saveProjectAsCurrent(project: ProjectItem): Promise<number> {
	const evicted = await runTransaction<number>(
		[STORE_PROJECTS, STORE_META, STORE_SESSION],
		'readwrite',
		(tx, setResult) => {
			setResult(0);
			const bodies = tx.objectStore(STORE_PROJECTS);
			const metas = tx.objectStore(STORE_META);
			bodies.put(project);
			metas.put(toProjectMeta(project));
			const pointer: SessionPointer = { id: SESSION_KEY, projectId: project.id };
			tx.objectStore(STORE_SESSION).put(pointer);

			const keys: ProjectKey[] = [];
			const request = metas.index('updatedAt').openKeyCursor();
			request.onsuccess = () => {
				const cursor = request.result;
				if (cursor) {
					const { primaryKey, key } = cursor;
					if (typeof primaryKey === 'string' && typeof key === 'number') {
						keys.push({ id: primaryKey, updatedAt: key });
					}
					cursor.continue();
					return;
				}
				const toDelete = selectProjectsToEvict(keys, project.id);
				for (const id of toDelete) {
					bodies.delete(id);
					metas.delete(id);
				}
				setResult(toDelete.length);
			};
		},
	);
	return evicted ?? 0;
}

/** Marks an already saved project as the current session */
export async function setCurrentProject(projectId: string): Promise<void> {
	await runTransaction<void>(STORE_SESSION, 'readwrite', (tx) => {
		const pointer: SessionPointer = { id: SESSION_KEY, projectId };
		tx.objectStore(STORE_SESSION).put(pointer);
	});
}

/** The project that was open last, or null when there is none or it no longer exists / is invalid */
export async function loadCurrentSession(): Promise<ProjectItem | null> {
	const project = await runTransaction<ProjectItem | null>(
		[STORE_PROJECTS, STORE_SESSION],
		'readonly',
		(tx, setResult) => {
			setResult(null);
			const pointerRequest = tx.objectStore(STORE_SESSION).get(SESSION_KEY);
			pointerRequest.onsuccess = () => {
				const pointer: unknown = pointerRequest.result;
				if (!isSessionPointer(pointer)) return;
				const projectRequest = tx.objectStore(STORE_PROJECTS).get(pointer.projectId);
				projectRequest.onsuccess = () => {
					const result = ProjectItemSchema.safeParse(projectRequest.result);
					setResult(result.success ? result.data : null);
				};
			};
		},
	);
	return project ?? null;
}

export async function saveProject(project: ProjectItem): Promise<void> {
	await runTransaction<void>([STORE_PROJECTS, STORE_META], 'readwrite', (tx) => {
		tx.objectStore(STORE_PROJECTS).put(project);
		tx.objectStore(STORE_META).put(toProjectMeta(project));
	});
}

/** One project with its whole body, or null when it is missing or fails validation */
export async function loadProject(id: string): Promise<ProjectItem | null> {
	const project = await runTransaction<ProjectItem | null>(
		STORE_PROJECTS,
		'readonly',
		(tx, setResult) => {
			setResult(null);
			const request = tx.objectStore(STORE_PROJECTS).get(id);
			request.onsuccess = () => {
				const result = ProjectItemSchema.safeParse(request.result);
				setResult(result.success ? result.data : null);
			};
		},
	);
	return project ?? null;
}

/** Updates the title of an existing project in both STORE_PROJECTS and STORE_META */
export async function renameProject(id: string, newTitle: string): Promise<boolean> {
	const trimmed = newTitle.trim();
	if (!trimmed) return false;

	const res = await runTransaction<boolean>(
		[STORE_PROJECTS, STORE_META],
		'readwrite',
		(tx, setResult) => {
			setResult(false);
			const projectStore = tx.objectStore(STORE_PROJECTS);
			const metaStore = tx.objectStore(STORE_META);

			const req = projectStore.get(id);
			req.onsuccess = () => {
				const projectParsed = ProjectItemSchema.safeParse(req.result);
				if (!projectParsed.success) return;

				const project = projectParsed.data;
				project.title = trimmed;
				projectStore.put(project);

				const metaReq = metaStore.get(id);
				metaReq.onsuccess = () => {
					const metaParsed = ProjectMetaSchema.safeParse(metaReq.result);
					if (metaParsed.success) {
						const meta = metaParsed.data;
						meta.title = trimmed;
						metaStore.put(meta);
					}
					setResult(true);
				};
			};
		},
	);
	return res ?? false;
}

export interface ProjectsListResult {
	projects: ProjectMeta[];
	/** Stored records that failed validation and are left out of `projects` */
	skipped: number;
}

export async function getProjectsList(): Promise<ProjectMeta[]> {
	return (await readProjectsList()).projects;
}

//! Читає лише `project-meta`: назва, мініатюра, дата, кількість штампів. Тіла проєктів (штрихи, історія, фон) не чіпаються
export async function readProjectsList(): Promise<ProjectsListResult> {
	const db = await openDB();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE_META, 'readonly');
		const req = tx.objectStore(STORE_META).index('updatedAt').openCursor(null, 'prev');
		const projects: ProjectMeta[] = [];
		let skipped = 0;

		req.onsuccess = () => {
			const cursor = req.result;
			if (cursor) {
				const validation = ProjectMetaSchema.safeParse(cursor.value);
				if (validation.success) {
					projects.push(validation.data);
				} else {
					skipped += 1;
				}
				cursor.continue();
			} else {
				resolve({ projects, skipped });
			}
		};

		req.onerror = () => reject(req.error);
	});
}

export async function deleteProject(id: string): Promise<void> {
	await runTransaction<void>([STORE_PROJECTS, STORE_META], 'readwrite', (tx) => {
		tx.objectStore(STORE_PROJECTS).delete(id);
		tx.objectStore(STORE_META).delete(id);
	});
}

export async function clearAllStorage(): Promise<void> {
	clearSettings();
	//! Після очищення всіх даних тур знову показується, як новому користувачу
	clearTourSeen();
	await runTransaction<void>([STORE_PROJECTS, STORE_META, STORE_SESSION], 'readwrite', (tx) => {
		tx.objectStore(STORE_PROJECTS).clear();
		tx.objectStore(STORE_META).clear();
		tx.objectStore(STORE_SESSION).clear();
	});
}
