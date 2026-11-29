const { test, expect } = require('@playwright/test');
const { adminUrl } = require('../support/servers');
const { signIn } = require('../support/admin');
const { waitForStoredPick } = require('../support/filepond');

const PAGE = '/element/skill';
const LOGO_INPUT = '#create_update_form input[name="skill_logo"]';
const TYPE_ERROR = 'must be a JPEG, PNG, GIF or WebP image';
const FIXTURE_IMAGE = require('node:path').resolve(__dirname, '..', 'fixtures', 'sample.png');
const FIXTURE_PDF = require('node:path').resolve(__dirname, '..', 'fixtures', 'sample.pdf');
const UNIQUE = Math.random().toString(36).substring(2, 15);
const NAME = `Skill ${UNIQUE}`;
const LOGO_NAME = `Logoed ${UNIQUE}`;
const REMOVED_NAME = `Removed ${UNIQUE}`;
const KEPT_NAME = `Kept ${UNIQUE}`;
const SCORED_NAME = `Scored ${UNIQUE}`;

/**
 * The table paginates, so a new row can land on a later page; search for it
 * instead of assuming it is on the first one.
 */
async function findRow(page, text) {
    await page.locator('.card-body input[type="search"]').first().fill(text);

    return page.locator('#sortable-skill tr', { hasText: text });
}

/**
 * The modal is saved over JS and then reloads the listing, so wait for that
 * reload before reading anything off the page: an older success banner or the
 * previous table would otherwise answer too early.
 */
async function save(page) {
    const documentBefore = await page.evaluate(() => performance.timeOrigin);

    await page.click('#create_update_form button[type="submit"]');

    // A new timeOrigin means the reloaded document is up. The load event can
    // fire before this test listens for it, and an evaluate that lands
    // mid-navigation is itself proof the reload started.
    await expect.poll(async () => {
        try {
            return await page.evaluate(() => performance.timeOrigin);
        } catch (error) {
            if (String(error).includes('Execution context was destroyed')) {
                return 'navigating';
            }

            throw error;
        }
    }).not.toBe(documentBefore);
    await expect(page.locator('.alert-success')).toBeVisible();
}

async function createSkill(page, name, { logo = false, score = null } = {}) {
    await page.click('a[data-bs-target="#create_update_modal"]');
    await page.fill('#skill_title', name);

    if (score !== null) {
        // The score is a noUiSlider control; drive it the way a user drag would.
        await page.evaluate((value) => {
            document.getElementById('slider-vertical-tooltip').noUiSlider.set(value);
        }, score);
    }

    if (logo) {
        await page.setInputFiles(LOGO_INPUT, FIXTURE_IMAGE);
        await waitForStoredPick(page, 'skill_logo');
    }

    await save(page);
}

async function openEdit(page, name) {
    const row = await findRow(page, name);
    await expect(row).toBeVisible();

    await row.locator('.btn-edit').click();

    await expect(page.locator('#create_update_modal')).toHaveClass(/show/);
}

/**
 * Bootstrap ignores a hide request that arrives while the modal is still
 * animating open, so retry the close instead of asserting on the first click.
 */
async function closeModal(page) {
    await expect(async () => {
        await page.click('#create_update_modal .btn-light');
        await expect(page.locator('#create_update_modal')).not.toHaveClass(/show/, {
            timeout: 500,
        });
    }).toPass({ timeout: 15_000 });
}

test.describe('skill element', () => {
    // These tests sign in and save through the modal, which reloads the listing.
    test.describe.configure({ timeout: 90_000 });

    test.beforeEach(async ({ page }) => {
        await signIn(page);
        await page.goto(`${adminUrl()}${PAGE}`);

        // FilePond is built by the page's module, so its existence (it lives in
        // the closed modal) means the page's handlers are bound too.
        await expect(page.locator('.filepond--root')).toHaveCount(1);
    });

    test('creates a skill through the modal', async ({ page }) => {
        await createSkill(page, NAME);

        await expect(await findRow(page, NAME)).toBeVisible();
    });

    test('keeps the modal and the typed values when the server rejects the save', async ({ page }) => {
        await page.click('a[data-bs-target="#create_update_modal"]');
        // Everything is valid in the browser, so only the server can reject it.
        await page.fill('#skill_title', 'X'.repeat(260));

        await page.click('#create_update_form button[type="submit"]');

        // No reload: the modal stays open with the error under the field.
        await expect(page.locator('#create_update_modal')).toHaveClass(/show/);
        await expect(page.locator('#skill_title')).toHaveClass(/is-invalid/);
        // Target the message the script injected, not the empty blade-level
        // .invalid-feedback holders for the non-JS path.
        await expect(page.locator('#create_update_modal [data-field-error]')).toContainText(
            'skill title field must not be greater than 255 characters'
        );
        await expect(page.locator('#skill_title')).toHaveValue('X'.repeat(260));
    });

    test('replaces a rejected logo with the valid file that follows it', async ({ page }) => {
        await page.click('a[data-bs-target="#create_update_modal"]');

        // Wrong type: rejected by the browser, nothing is posted.
        await page.setInputFiles(LOGO_INPUT, FIXTURE_PDF);
        await expect(page.locator('.filepond--file-status-main')).toContainText(TYPE_ERROR);

        // The rejected item has to go, or the field looks like it holds two files.
        await page.setInputFiles(LOGO_INPUT, FIXTURE_IMAGE);
        await expect(page.locator('.filepond--item')).toHaveCount(1);
        await expect(page.locator('.filepond--item').getByText(TYPE_ERROR)).toHaveCount(0);
    });

    test('refuses an oversized logo as soon as it is picked', async ({ page }) => {
        await page.click('a[data-bs-target="#create_update_modal"]');

        // Oversized image: the 10 MB ceiling is the one the server enforces.
        await page.setInputFiles(LOGO_INPUT, {
            name: 'huge.png',
            mimeType: 'image/png',
            buffer: Buffer.alloc(11 * 1024 * 1024),
        });
        await expect(page.locator('.filepond--file-status-main')).toContainText('too large');
        await expect(page.locator('.filepond--file-status-sub')).toContainText('10 MB');
    });

    test('shows the stored logo when editing', async ({ page }) => {
        await createSkill(page, LOGO_NAME, { logo: true });
        await openEdit(page, LOGO_NAME);

        await expect(page.locator('#current_skill_logo')).toBeVisible();
        await expect(page.locator('#current_skill_logo_image')).toHaveAttribute(
            'src',
            /uploads\/skill\/.+\.webp$/
        );
    });

    test('keeps the logo when an edit does not touch it', async ({ page }) => {
        await createSkill(page, KEPT_NAME, { logo: true });
        await openEdit(page, KEPT_NAME);

        // Nothing is picked or removed; the stored file must survive the save.
        await save(page);

        await openEdit(page, KEPT_NAME);
        await expect(page.locator('#current_skill_logo')).toBeVisible();
    });

    test('removes the stored logo and falls back to the placeholder', async ({ page }) => {
        await createSkill(page, REMOVED_NAME, { logo: true });
        await openEdit(page, REMOVED_NAME);

        await page.click('#current_skill_logo_remove');
        await expect(page.locator('#current_skill_logo')).toBeHidden();
        await expect(page.locator('#current_skill_logo_removed')).toBeVisible();

        await save(page);

        // The row falls back to the placeholder image once the logo is gone.
        const row = await findRow(page, REMOVED_NAME);
        await expect(row.locator('img')).toHaveAttribute('src', /static\/module\/skill\.png$/);
    });

    test('restores the stored score when editing', async ({ page }) => {
        await createSkill(page, SCORED_NAME, { score: 75 });
        await openEdit(page, SCORED_NAME);

        await expect(page.locator('#skill_score')).toHaveValue('75');
    });

    test('shows a blank create form after closing an edit', async ({ page }) => {
        await createSkill(page, `Reset ${UNIQUE}`, { logo: true, score: 75 });
        await openEdit(page, `Reset ${UNIQUE}`);

        await closeModal(page);

        await page.click('a[data-bs-target="#create_update_modal"]');

        await expect(page.locator('#create_update_modal_title')).toHaveText('Create skill info');
        await expect(page.locator('#skill_title')).toHaveValue('');
        await expect(page.locator('#skill_status')).toHaveValue('1');
        await expect(page.locator('#skill_score')).toHaveValue('100');
        await expect(page.locator('#create_update_modal .ql-editor')).toHaveText('');
        await expect(page.locator('.filepond--item')).toHaveCount(0);
        await expect(page.locator('#current_skill_logo')).toBeHidden();
    });
});
