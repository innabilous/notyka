import { EditorSettings, ProjectItem } from '@/types/storage.types';
import { EditorSettingsSchema } from '@/schemas/editor-settings.schema';
import { ProjectItemSchema } from '@/schemas/project.schema';
import { ProjectKey, selectProjectsToEvict } from '@/helpers/project-limit.helpers';

const SETTINGS_KEY = 'notyka_editor_settings';
const DB_NAME = 'notyka_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_SESSION = 'session';

export function saveSettings(settings: EditorSettings): void {
	if (typeof window === 'undefined') return;
	try {
		localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
	} catch (e) {
		console.warn('Failed to save settings to localStorage:', e);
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
 */
export type SettingsLoad =
	| { status: 'loaded'; settings: EditorSettings }
	| { status: 'missing' }
	| { status: 'invalid' };

export function readSettings(): SettingsLoad {
	if (typeof window === 'undefined') return { status: 'missing' };
	try {
		const raw = localStorage.getItem(SETTINGS_KEY);
		if (!raw) return { status: 'missing' };
		const parsed = JSON.parse(raw);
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

		request.onupgradeneeded = () => {
			const db = request.result;
			if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
				const store = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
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
 * Saves the project and marks it as the current session in a single transaction, so the project
 * is written once and the session can never point at a project that failed to save.
 */
/**
 * Saves the project and makes it the current one. When that pushes the history over the limit, the
 * least recently updated projects are deleted in the same transaction.
 * Resolves with the number of deleted projects.
 */
export async function saveProjectAsCurrent(project: ProjectItem): Promise<number> {
	const evicted = await runTransaction<number>(
		[STORE_PROJECTS, STORE_SESSION],
		'readwrite',
		(tx, setResult) => {
			setResult(0);
			const projects = tx.objectStore(STORE_PROJECTS);
			projects.put(project);
			const pointer: SessionPointer = { id: SESSION_KEY, projectId: project.id };
			tx.objectStore(STORE_SESSION).put(pointer);

			// A key cursor reads only ids and dates, not the heavy project bodies
			const keys: ProjectKey[] = [];
			const request = projects.index('updatedAt').openKeyCursor();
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
				for (const id of toDelete) projects.delete(id);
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
	await runTransaction<void>(STORE_PROJECTS, 'readwrite', (tx) => {
		tx.objectStore(STORE_PROJECTS).put(project);
	});
}

export interface ProjectsListResult {
	projects: ProjectItem[];
	/** Stored records that failed validation and are left out of `projects` */
	skipped: number;
}

export async function getProjectsList(): Promise<ProjectItem[]> {
	return (await readProjectsList()).projects;
}

export async function readProjectsList(): Promise<ProjectsListResult> {
	const db = await openDB();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE_PROJECTS, 'readonly');
		const store = tx.objectStore(STORE_PROJECTS);
		const index = store.index('updatedAt');
		const req = index.openCursor(null, 'prev');
		const projects: ProjectItem[] = [];
		let skipped = 0;

		req.onsuccess = () => {
			const cursor = req.result;
			if (cursor) {
				const validation = ProjectItemSchema.safeParse(cursor.value);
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
	await runTransaction<void>(STORE_PROJECTS, 'readwrite', (tx) => {
		tx.objectStore(STORE_PROJECTS).delete(id);
	});
}

export async function clearAllStorage(): Promise<void> {
	clearSettings();
	await runTransaction<void>([STORE_PROJECTS, STORE_SESSION], 'readwrite', (tx) => {
		tx.objectStore(STORE_PROJECTS).clear();
		tx.objectStore(STORE_SESSION).clear();
	});
}
