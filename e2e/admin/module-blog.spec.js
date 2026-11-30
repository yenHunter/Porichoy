const { test, expect } = require('@playwright/test');
const { adminUrl } = require('../support/servers');
const { signIn } = require('../support/admin');
const { waitForStoredPick } = require('../support/filepond');

const PAGE = '/module/blog';
const IMAGE_INPUT = '#create_update_form input[name="blog_image"]';
const FEATURED_INPUT = '#create_update_form input[name="blog_featured_image"]';
const TYPE_ERROR = 'must be a JPEG, PNG, GIF or WebP image';
const FIXTURE_IMAGE = require('node:path').resolve(__dirname, '..', 'fixtures', 'sample.png');
const FIXTURE_PDF = require('node:path').resolve(__dirname, '..', 'fixtures', 'sample.pdf');
const UNIQUE = Math.random().toString(36).substring(2, 15);
const TITLE = `E2E Post ${UNIQUE}`;
const IMAGE_TITLE = `Imaged Post ${UNIQUE}`;
const REMOVED_TITLE = `Removed Post ${UNIQUE}`;

/**
 * The table paginates, so a new row can land on a later page; search for it
 * instead of assuming it is on the first one.
 */
async function findRow(page, text) {
    await page.locator('.card-body input[type="search"]').first().fill(text);

    return page.locator('#sortable-blog tr', { hasText: text });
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
    // mid-navigation is itself proof the reload started. The blog page is the
    // heaviest form in the suite (Quill plus two FilePonds), so its first
    // reload after a cold server start needs more than the default 10s.
    await expect.poll(async () => {
        try {
            return await page.evaluate(() => performance.timeOrigin);
        } catch (error) {
            if (String(error).includes('Execution context was destroyed')) {
                return 'navigating';
            }

            throw error;
        }
    }, { timeout: 30_000 }).not.toBe(documentBefore);
    await expect(page.locator('.alert-success')).toBeVisible();
}

async function createPost(page, title, { image = false, featured = false, published = '' } = {}) {
    await page.click('a[data-bs-target="#create_update_modal"]');
    await page.fill('#blog_title', title);
    await page.fill('#blog_excerpt', 'Written by the browser test.');
    await page.fill('#keywords', 'e2e, browser');

    if (published) {
        await page.fill('#blog_published', published);
    }

    await page.locator('#blog-content-editor .ql-editor').fill('Body written with Quill.');

    if (image) {
        await page.setInputFiles(IMAGE_INPUT, FIXTURE_IMAGE);
        await waitForStoredPick(page, 'blog_image');
    }

    if (featured) {
        await page.setInputFiles(FEATURED_INPUT, FIXTURE_IMAGE);
        await waitForStoredPick(page, 'blog_featured_image');
    }

    await save(page);
}

async function openEdit(page, title) {
    const row = await findRow(page, title);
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

test.describe('blog module', () => {
    // These tests sign in and save through the modal, which reloads the listing.
    test.describe.configure({ timeout: 90_000 });

    test.beforeEach(async ({ page }) => {
        await signIn(page);
        await page.goto(`${adminUrl()}${PAGE}`);

        // Both FilePonds are built by the page's module, so their existence
        // means the page's handlers are bound too.
        await expect(page.locator('.filepond--root')).toHaveCount(2);
    });

    test('creates a blog post with Quill and FilePond', async ({ page }) => {
        await page.click('a[data-bs-target="#create_update_modal"]');
        await page.fill('#blog_title', TITLE);
        await page.fill('#blog_excerpt', 'Written by the browser test.');
        await page.fill('#keywords', 'e2e, browser');
        await page.fill('#blog_published', '2026-04-08T10:30');

        // Quill mirrors its HTML into the hidden field the form posts.
        await page.locator('#blog-content-editor .ql-editor').fill('Body written with Quill.');
        await expect(page.locator('#blog_content_hidden')).toHaveValue(/<p>Body written with Quill.<\/p>/);

        // FilePond stores the picked file in the real input, but only after it
        // has read it: submitting before that posts no image.
        await page.setInputFiles(IMAGE_INPUT, FIXTURE_IMAGE);
        await waitForStoredPick(page, 'blog_image');

        await save(page);

        const created = await findRow(page, TITLE);
        await expect(created).toBeVisible();
        await expect(created.locator('img')).toHaveAttribute('src', /uploads\/blog\/images\/.+\.webp$/);
    });

    test('keeps the modal and the typed values when the server rejects the save', async ({ page }) => {
        await page.click('a[data-bs-target="#create_update_modal"]');
        // Everything is valid in the browser, so only the server can reject it.
        await page.fill('#blog_title', 'X'.repeat(260));
        await page.fill('#blog_excerpt', 'Keep me');

        await page.click('#create_update_form button[type="submit"]');

        // No reload: the modal stays open with the error under the field.
        await expect(page.locator('#create_update_modal')).toHaveClass(/show/);
        await expect(page.locator('#blog_title')).toHaveClass(/is-invalid/);
        await expect(page.locator('#create_update_modal .invalid-feedback')).toContainText(
            'blog title field must not be greater than 255 characters'
        );
        await expect(page.locator('#blog_excerpt')).toHaveValue('Keep me');
    });

    test('replaces a rejected image with the valid file that follows it', async ({ page }) => {
        await page.click('a[data-bs-target="#create_update_modal"]');

        // Wrong type: rejected by the browser, nothing is posted.
        await page.setInputFiles(IMAGE_INPUT, FIXTURE_PDF);
        await expect(page.locator('.filepond--file-status-main').first()).toContainText(TYPE_ERROR);

        // The rejected item has to go, or the field looks like it holds two files.
        await page.setInputFiles(IMAGE_INPUT, FIXTURE_IMAGE);
        await expect(page.locator('.filepond--item')).toHaveCount(1);
        await expect(page.locator('.filepond--item').getByText(TYPE_ERROR)).toHaveCount(0);
    });

    test('refuses an oversized featured image as soon as it is picked', async ({ page }) => {
        await page.click('a[data-bs-target="#create_update_modal"]');

        await page.setInputFiles(FEATURED_INPUT, {
            name: 'huge.png',
            mimeType: 'image/png',
            buffer: Buffer.alloc(11 * 1024 * 1024),
        });
        await expect(page.locator('.filepond--file-status-main').first()).toContainText('too large');
        await expect(page.locator('.filepond--file-status-sub').first()).toContainText('10 MB');
    });

    test('shows the stored images when editing', async ({ page }) => {
        await createPost(page, IMAGE_TITLE, { image: true, featured: true });
        await openEdit(page, IMAGE_TITLE);

        await expect(page.locator('#current_blog_image')).toBeVisible();
        await expect(page.locator('#current_blog_image_image')).toHaveAttribute(
            'src',
            /uploads\/blog\/images\/.+\.webp$/
        );
        await expect(page.locator('#current_blog_featured_image')).toBeVisible();
        await expect(page.locator('#current_blog_featured_image_image')).toHaveAttribute(
            'src',
            /uploads\/blog\/featured\/.+\.webp$/
        );
    });

    test('removes the stored image and the row falls back to the placeholder', async ({ page }) => {
        await createPost(page, REMOVED_TITLE, { image: true });
        await openEdit(page, REMOVED_TITLE);

        await page.click('#current_blog_image_remove');
        await expect(page.locator('#current_blog_image')).toBeHidden();
        await expect(page.locator('#current_blog_image_removed')).toBeVisible();

        await save(page);

        const row = await findRow(page, REMOVED_TITLE);
        await expect(row.locator('img')).toHaveAttribute('src', /static\/module\/blog\.png$/);

        await openEdit(page, REMOVED_TITLE);
        await expect(page.locator('#current_blog_image')).toBeHidden();
    });

    test('restores the publish time in the application timezone when editing', async ({ page }) => {
        // 01:30 local is the previous day in UTC: reading the raw ISO attribute
        // would put yesterday's 19:30 into the field instead.
        await createPost(page, `Timed Post ${UNIQUE}`, { published: '2026-04-08T01:30' });
        await openEdit(page, `Timed Post ${UNIQUE}`);

        await expect(page.locator('#blog_published')).toHaveValue('2026-04-08T01:30');
    });

    test('shows a blank create form after closing an edit', async ({ page }) => {
        await createPost(page, `Reset Post ${UNIQUE}`, { image: true, published: '2026-04-08T10:30' });
        await openEdit(page, `Reset Post ${UNIQUE}`);

        await closeModal(page);

        await page.click('a[data-bs-target="#create_update_modal"]');

        await expect(page.locator('#create_update_modal_title')).toHaveText('Create blog post');
        await expect(page.locator('#blog_title')).toHaveValue('');
        await expect(page.locator('#blog_excerpt')).toHaveValue('');
        await expect(page.locator('#blog_published')).toHaveValue('');
        await expect(page.locator('#category_id')).toHaveValue('');
        await expect(page.locator('#blog_status')).toHaveValue('1');
        await expect(page.locator('#blog_content_hidden')).toHaveValue('');
        await expect(page.locator('.filepond--item')).toHaveCount(0);
        await expect(page.locator('#current_blog_image')).toBeHidden();
    });
});
