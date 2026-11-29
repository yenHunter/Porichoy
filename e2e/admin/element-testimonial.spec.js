const { test, expect } = require('@playwright/test');
const { adminUrl } = require('../support/servers');
const { signIn } = require('../support/admin');

const PAGE = '/element/testimonial';
const CLIENT_PAGE = '/element/client';
const UNIQUE = Math.random().toString(36).substring(2, 15);
const CLIENT_NAME = `Reviewer ${UNIQUE}`;
const NAME = `Testimonial ${UNIQUE}`;
const RATED_NAME = `Rated ${UNIQUE}`;

/**
 * The table paginates, so a new row can land on a later page; search for it
 * instead of assuming it is on the first one.
 */
async function findRow(page, text) {
    await page.locator('.card-body input[type="search"]').first().fill(text);

    return page.locator('#sortable-testimonial tr', { hasText: text });
}

/**
 * The modal is saved over JS and then reloads the listing, so wait for that
 * reload before reading anything off the page: an older success banner or the
 * previous table would otherwise answer too early.
 */
async function save(page) {
    const documentBefore = await page.evaluate(() => performance.timeOrigin);

    await page.click('#create_update_form button[type="submit"]');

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

/**
 * A testimonial hangs off a client, and the e2e database seeds none, so each
 * test creates the client it needs through the client element's own modal.
 */
async function createClient(page, name) {
    await page.goto(`${adminUrl()}${CLIENT_PAGE}`);
    await page.click('a[data-bs-target="#create_update_modal"]');
    await page.fill('#client_name', name);
    await page.fill('#client_email', `${name.replace(/\s+/g, '.').toLowerCase()}@example.test`);
    await save(page);
}

/** Open the testimonial page and return the id of the created client's option. */
async function openPage(page, clientName) {
    await page.goto(`${adminUrl()}${PAGE}`);

    const option = page.locator('#client_id option', { hasText: clientName }).first();
    await expect(option).toHaveCount(1);

    return option.getAttribute('value');
}

/** Fill the modal and save it; callers open the modal first. */
async function fillTestimonial(page, clientId, name, review = 4) {
    await page.selectOption('#client_id', clientId);
    await page.fill('#testimonial_title', name);
    await page.fill('#testimonial_review', String(review));
    await page.fill('#testimonial_details', `What ${name} had to say.`);
}

async function createTestimonial(page, clientName, name, review = 4) {
    const clientId = await openPage(page, clientName);
    await page.click('a[data-bs-target="#create_update_modal"]');
    await fillTestimonial(page, clientId, name, review);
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
        // The footer's Close link only: the rating's minus/plus buttons are
        // .btn-light too, and clicking one would leave the modal open.
        await page.click('#create_update_modal .modal-footer a.btn-light');
        await expect(page.locator('#create_update_modal')).not.toHaveClass(/show/, {
            timeout: 500,
        });
    }).toPass({ timeout: 15_000 });
}

test.describe('testimonial element', () => {
    // These tests sign in, create a client, then save through the modal.
    test.describe.configure({ timeout: 120_000 });

    test.beforeEach(async ({ page }) => {
        await signIn(page);
    });

    test('creates a testimonial through the modal', async ({ page }) => {
        const client = `${CLIENT_NAME} one`;
        await createClient(page, client);
        await createTestimonial(page, client, NAME, 4);

        const row = await findRow(page, NAME);
        await expect(row).toBeVisible();
        // Four stars in the Review column, matching the rating that was saved.
        await expect(row.locator('i.ti-star')).toHaveCount(4);
    });

    test('keeps the modal and the typed values when the server rejects the save', async ({ page }) => {
        const client = `${CLIENT_NAME} two`;
        await createClient(page, client);
        const clientId = await openPage(page, client);

        await page.click('a[data-bs-target="#create_update_modal"]');
        await page.selectOption('#client_id', clientId);
        // Everything is valid in the browser, so only the server can reject it.
        await page.fill('#testimonial_title', 'X'.repeat(260));
        await page.fill('#testimonial_review', '3');
        await page.fill('#testimonial_details', 'Still here after the rejection.');

        await page.click('#create_update_form button[type="submit"]');

        // No reload: the modal stays open with the error under the field.
        await expect(page.locator('#create_update_modal')).toHaveClass(/show/);
        await expect(page.locator('#testimonial_title')).toHaveClass(/is-invalid/);
        // Target the message the script injected, not the empty blade-level
        // .invalid-feedback holders for the non-JS path.
        await expect(page.locator('#create_update_modal [data-field-error]').filter({ hasText: 'testimonial title' }))
            .toContainText('testimonial title field must not be greater than 255 characters');
        await expect(page.locator('#testimonial_title')).toHaveValue('X'.repeat(260));
        await expect(page.locator('#testimonial_review')).toHaveValue('3');
        await expect(page.locator('#client_id')).toHaveValue(clientId);
        await expect(page.locator('#testimonial_details')).toHaveValue('Still here after the rejection.');
    });

    test('restores the stored rating and status when editing', async ({ page }) => {
        const client = `${CLIENT_NAME} three`;
        await createClient(page, client);
        await createTestimonial(page, client, RATED_NAME, 2);

        await openEdit(page, RATED_NAME);

        await expect(page.locator('#testimonial_review')).toHaveValue('2');
        await expect(page.locator('#testimonial_status')).toHaveValue('1');
        await expect(page.locator('#client_id')).toHaveValue(/.+/);
    });

    test('shows a blank create form after closing an edit', async ({ page }) => {
        const client = `${CLIENT_NAME} four`;
        await createClient(page, client);
        await createTestimonial(page, client, `Reset ${UNIQUE}`, 3);

        await openEdit(page, `Reset ${UNIQUE}`);
        await closeModal(page);

        await page.click('a[data-bs-target="#create_update_modal"]');

        await expect(page.locator('#create_update_modal_title')).toHaveText('Create testimonial info');
        await expect(page.locator('#client_id')).toHaveValue('');
        await expect(page.locator('#testimonial_title')).toHaveValue('');
        await expect(page.locator('#testimonial_review')).toHaveValue('5');
        await expect(page.locator('#testimonial_status')).toHaveValue('1');
        await expect(page.locator('#testimonial_details')).toHaveValue('');
        await expect(page.locator('#create_update_modal [data-field-error]')).toHaveCount(0);
    });

    test('refuses a rating outside one to five before posting', async ({ page }) => {
        const client = `${CLIENT_NAME} five`;
        await createClient(page, client);
        const clientId = await openPage(page, client);

        await page.click('a[data-bs-target="#create_update_modal"]');
        await fillTestimonial(page, clientId, `Out of range ${UNIQUE}`, 6);

        const documentBefore = await page.evaluate(() => performance.timeOrigin);
        await page.click('#create_update_form button[type="submit"]');

        // The number input's own min/max stop the submit, so nothing is sent.
        await expect(page.locator('#create_update_modal')).toHaveClass(/show/);
        await expect(page.locator('.alert-success')).toHaveCount(0);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentBefore);
    });
});
