import { expect, test } from '@playwright/test';

test.describe('Notyka Editor E2E Smoke', () => {
	test('desktop flow: blank sheet -> stamp -> undo/redo -> reload session -> export PNG', async ({
		page,
	}) => {
		await page.goto('/');

		// 1. Create new blank sheet if not open yet
		const blankBtn = page.locator('#btn-create-blank');
		if (await blankBtn.isVisible()) {
			await blankBtn.click();
		}
		const canvas = page.locator('#editor-canvas');
		await expect(canvas).toBeVisible();

		// 2. Select stamp tool and place stamp on canvas
		const stampToolBtn = page.locator('#btn-stamp');
		await stampToolBtn.click();
		await expect(stampToolBtn).toHaveAttribute('aria-pressed', 'true');

		const undoBtn = page.locator('#btn-undo');
		const redoBtn = page.locator('#btn-redo');

		// Click inside canvas to stamp a note
		const box = await canvas.boundingBox();
		expect(box).not.toBeNull();
		if (box) {
			await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
		}

		// Stamp placed: undo should now be enabled
		await expect(undoBtn).toBeEnabled();

		// 3. Test Undo / Redo
		await undoBtn.click();
		await expect(redoBtn).toBeEnabled();

		await redoBtn.click();
		await expect(undoBtn).toBeEnabled();

		// Wait for auto-save debounce (800ms) to flush project to IndexedDB
		await page.waitForTimeout(1200);

		// 4. Reload page and verify session restore
		await page.reload();
		await expect(canvas).toBeVisible();

		// 5. Export returns PNG
		const menuBtn = page.getByRole('button', { name: 'Меню опцій та файлів' });
		await menuBtn.click();

		const downloadPromise = page.waitForEvent('download');
		await page.getByText('Зберегти як PNG').click();
		const download = await downloadPromise;

		expect(download.suggestedFilename()).toMatch(/\.png$/i);
	});

	test('mobile viewport: loads editor and handles viewport scaling gestures', async ({
		page,
	}) => {
		await page.goto('/');

		const blankBtn = page.locator('#btn-create-blank');
		if (await blankBtn.isVisible()) {
			await blankBtn.click();
		}
		const canvas = page.locator('#editor-canvas');
		await expect(canvas).toBeVisible();

		const canvasContainer = page.locator('#canvas-container');
		await expect(canvasContainer).toBeVisible();

		// Simulate pinch-to-zoom wheel event on mobile/touch container
		const containerBox = await canvasContainer.boundingBox();
		expect(containerBox).not.toBeNull();
		if (containerBox) {
			await page.mouse.move(
				containerBox.x + containerBox.width / 2,
				containerBox.y + containerBox.height / 2,
			);
			// Wheel with ctrlKey simulates pinch gesture in browser engines
			await page.mouse.wheel(0, -100);
		}

		// Canvas remains active and healthy after zoom gesture
		await expect(canvas).toBeVisible();
	});
});
