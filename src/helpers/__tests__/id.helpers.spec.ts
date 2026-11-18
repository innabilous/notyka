import { describe, expect, it } from 'vitest';
import { createId } from '../id.helpers';

describe('id.helpers', () => {
	it('generates unique ids without prefix', () => {
		const id1 = createId();
		const id2 = createId();
		expect(id1).toBeTruthy();
		expect(id2).toBeTruthy();
		expect(id1).not.toBe(id2);
	});

	it('generates unique ids with prefix', () => {
		const stampId = createId('stamp');
		const projId = createId('proj');
		expect(stampId.startsWith('stamp_')).toBe(true);
		expect(projId.startsWith('proj_')).toBe(true);
	});
});
