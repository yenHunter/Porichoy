import DataTable from "datatables.net";
import 'datatables.net-bs5'
import 'datatables.net-responsive'
import 'datatables.net-responsive-bs5'

import 'jquery-ui-dist/jquery-ui';
import axios from 'axios';
import Swal from 'sweetalert2';
import { route } from 'ziggy-js';

import { registerPlugin, create, FileStatus } from 'filepond';
import FilePondPluginImagePreview from 'filepond-plugin-image-preview';
import FilePondPluginFileValidateType from 'filepond-plugin-file-validate-type';
import FilePondPluginFileValidateSize from 'filepond-plugin-file-validate-size';

import 'filepond/dist/filepond.min.css';
import 'filepond-plugin-image-preview/dist/filepond-plugin-image-preview.css';

import Quill from 'quill';
import 'quill/dist/quill.snow.css';

import noUiSlider from 'nouislider'

let myQuill;

// The score a new skill starts at: the same value as the `skill_score` column
// default and SkillInfo::DEFAULT_SCORE, so a blank form saves what a blank
// insert would.
const DEFAULT_SCORE = 100;

// The same limits the server enforces, applied to the picked file so a wrong
// type or an oversized image is refused before anything is sent.
const LOGO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const LOGO_MAX_BYTES = 10 * 1024 * 1024;

function createSlider(el, options, height) {
    if (el && typeof noUiSlider !== 'undefined') {
        if (height) el.style.height = height;
        // Return the created instance
        return noUiSlider.create(el, options);
    }
    return null;
}

const mySlider = createSlider(document.getElementById('slider-vertical-tooltip'), {
    start: DEFAULT_SCORE,
    step: 0.5,
    behaviour: 'drag',
    tooltips: true,
    range: { min: 0, max: 100 }
});

if (mySlider) {
    mySlider.on('update', function (values, handle) {
        document.getElementById('skill_score').value = values[handle];
    });
}

$(document).ready(function () {
    try {
        const icons = Quill.import('ui/icons');
        icons['bold'] = '<i class="ti ti-bold fs-lg"></i>';
        icons['italic'] = '<i class="ti ti-italic fs-lg"></i>';
        icons['underline'] = '<i class="ti ti-underline fs-lg"></i>';
        icons['strike'] = '<i class="ti ti-strikethrough fs-lg"></i>';
        icons['list'] = '<i class="ti ti-list fs-lg"></i>';
        icons['bullet'] = '<i class="ti ti-list-ul fs-lg"></i>';
        icons['indent'] = '<i class="ti ti-indent-increase fs-lg"></i>';
        icons['outdent'] = '<i class="ti ti-indent-decrease fs-lg"></i>';
        icons['link'] = '<i class="ti ti-link fs-lg"></i>';
        icons['image'] = '<i class="ti ti-photo fs-lg"></i>';
        icons['video'] = '<i class="ti ti-video fs-lg"></i>';
        icons['code-block'] = '<i class="ti ti-code fs-lg"></i>';
        icons['clean'] = '<i class="ti ti-trash fs-lg"></i>';
        icons['color'] = '<i class="ti ti-paint fs-lg"></i>';
        icons['background'] = '<i class="ti ti-background fs-lg"></i>';
        icons['script']['super'] = '<i class="ti ti-superscript fs-lg"></i>';
        icons['script']['sub'] = '<i class="ti ti-subscript fs-lg"></i>';
        icons['blockquote'] = '<i class="ti ti-blockquote fs-lg"></i>';
        icons['align'][''] = '<i class="ti ti-align-left fs-lg"></i>';
        icons['align']['center'] = '<i class="ti ti-align-center fs-lg"></i>';
        icons['align']['right'] = '<i class="ti ti-align-right fs-lg"></i>';
        icons['align']['justify'] = '<i class="ti ti-align-justified fs-lg"></i>';
        icons['header']['1'] = '<i class="ti ti-h-1 fs-lg"></i>';
        icons['header']['2'] = '<i class="ti ti-h-2 fs-lg"></i>';
        icons['header']['3'] = '<i class="ti ti-h-3 fs-lg"></i>';
        icons['header'][''] = '<i class="ti ti-letter-t fs-lg"></i>'; // Normal text
    } catch (e) {
        console.warn('Quill Icon customization failed:', e);
    }

    if (document.getElementById('skill-details-editor')) {
        myQuill = new Quill('#skill-details-editor', {
            theme: 'snow',
            modules: {
                toolbar: [
                    [{ 'font': [] }],
                    ['bold', 'italic', 'underline', 'strike'],
                    [{ 'color': [] }, { 'background': [] }],
                    [{ 'script': 'super' }, { 'script': 'sub' }],
                    [{ 'header': [false, 1, 2, 3, 4, 5, 6] }],
                    ['blockquote', 'code-block'],
                    [{ 'list': 'ordered' }, { 'list': 'bullet' }, { 'indent': '-1' }, { 'indent': '+1' }],
                    [{ 'align': [] }],
                    ['link', 'image', 'video'],
                    ['clean']
                ]
            }
        });

        myQuill.on('text-change', function () {
            document.getElementById('skill_details_hidden').value = myQuill.root.innerHTML;
        });
    }
});

new DataTable('[data-tables="basic"]', {
    language: {
        paginate: {
            first: '<i class="ti ti-chevrons-left"></i>', // Tabler First
            previous: '<i class="ti ti-chevron-left"></i>', // Tabler Prev
            next: '<i class="ti ti-chevron-right"></i>', // Tabler Next
            last: '<i class="ti ti-chevrons-right"></i>', // Tabler Last
        },
    },
});

// Register plugin
registerPlugin(
    FilePondPluginImagePreview,
    FilePondPluginFileValidateType,
    FilePondPluginFileValidateSize
);

const form = document.getElementById('create_update_form');
const submitButton = form.querySelector('button[type="submit"]');
const statusInput = document.getElementById('skill_status');
const scoreInput = document.getElementById('skill_score');
const currentLogoCard = document.getElementById('current_skill_logo');
const currentLogoImage = document.getElementById('current_skill_logo_image');
const removeLogoInput = document.getElementById('remove_skill_logo');
const removeLogoButton = document.getElementById('current_skill_logo_remove');
const logoRemovedNotice = document.getElementById('current_skill_logo_removed');
const undoRemoveButton = document.getElementById('current_skill_logo_undo');

let currentLogoUrl = '';
let skillPond = null;

const logoInput = form.querySelector('input[name="skill_logo"]');

if (logoInput) {
    skillPond = create(logoInput, {
        allowImagePreview: true,
        imagePreviewHeight: 150,
        allowMultiple: false,
        acceptedFileTypes: LOGO_MIME_TYPES,
        maxFileSize: LOGO_MAX_BYTES,
        // Report the limit in the same units the help text uses.
        fileSizeBase: 1024,
        instantUpload: false,
        storeAsFile: true,
        labelIdle: 'Drag & drop a logo or <span class="filepond--label-action">Browse</span>',
        labelFileTypeNotAllowed: 'The skill logo must be a JPEG, PNG, GIF or WebP image.',
        labelMaxFileSizeExceeded: 'This logo is too large.',
        labelMaxFileSize: 'The maximum size is {filesize}.',
        // A rejected file stays in the list on its own, so an accepted pick
        // would sit next to it and the field would look like it holds two.
        onaddfile: (error) => {
            if (!error) {
                dropRejectedFiles(skillPond);
                // The new pick replaces the stored logo, so the card and any
                // queued removal are no longer relevant.
                resetLogoRemoval();
                currentLogoCard.classList.add('d-none');
            }
        },
        onremovefile: () => {
            if (currentLogoUrl && removeLogoInput.value !== '1') {
                currentLogoCard.classList.remove('d-none');
            }
        },
    });
}

/**
 * Remove files FilePond rejected (wrong type, too large) from the list.
 */
function dropRejectedFiles(pond) {
    pond.getFiles()
        .filter(file => file.status === FileStatus.LOAD_ERROR)
        .forEach(file => pond.removeFile(file));
}

/**
 * Show the logo already saved for the record being edited (or hide the card
 * when creating, or when the record has no logo yet).
 */
function setCurrentLogo(url) {
    currentLogoUrl = url || '';

    if (currentLogoUrl) {
        currentLogoImage.src = currentLogoUrl;
        currentLogoCard.classList.remove('d-none');

        return;
    }

    currentLogoImage.removeAttribute('src');
    currentLogoCard.classList.add('d-none');
}

/** Clear a queued logo removal (a new pick or a reset supersedes it). */
function resetLogoRemoval() {
    removeLogoInput.value = '0';
    logoRemovedNotice.classList.add('d-none');
}

removeLogoButton.addEventListener('click', () => {
    removeLogoInput.value = '1';
    currentLogoCard.classList.add('d-none');
    logoRemovedNotice.classList.remove('d-none');
});

undoRemoveButton.addEventListener('click', () => {
    resetLogoRemoval();

    if (currentLogoUrl) {
        currentLogoCard.classList.remove('d-none');
    }
});

/**
 * Move the slider (and the hidden field it mirrors) to a score. The slider
 * only accepts values inside its own 0–100 range.
 */
function setScore(value) {
    const score = Number(value ?? DEFAULT_SCORE);
    const safe = Math.min(100, Math.max(0, Number.isFinite(score) ? score : DEFAULT_SCORE));

    if (mySlider) {
        mySlider.set(safe);
    }

    if (scoreInput) {
        scoreInput.value = safe;
    }
}

/**
 * Show one validation message under the field it belongs to.
 */
function setFieldError(input, message) {
    clearFieldError(input);

    if (!message) {
        return;
    }

    input.classList.add('is-invalid');

    const holder = input.closest('.col-lg-12') || input.closest('.col-lg-6')
        || input.closest('.col-lg-4') || input.parentElement;
    const feedback = document.createElement('div');
    feedback.className = 'invalid-feedback d-block';
    feedback.dataset.fieldError = 'true';
    feedback.textContent = message;
    holder.appendChild(feedback);
}

function clearFieldError(input) {
    input.classList.remove('is-invalid');

    const holder = input.closest('.col-lg-12') || input.closest('.col-lg-6')
        || input.closest('.col-lg-4') || input.parentElement;
    holder?.querySelectorAll('[data-field-error]').forEach(node => node.remove());
}

function clearFormErrors() {
    form.querySelectorAll('.is-invalid').forEach(input => input.classList.remove('is-invalid'));
    form.querySelectorAll('[data-field-error]').forEach(node => node.remove());
}

/** Paint a 422 payload under its fields, then jump to the first one. */
function showFormErrors(errors) {
    Object.entries(errors).forEach(([field, messages]) => {
        const input = form.elements[field];

        if (!input || messages.length === 0) {
            return;
        }

        setFieldError(input, messages[0]);
    });

    const first = form.querySelector('.is-invalid');

    if (first) {
        first.scrollIntoView({ block: 'center' });
        first.focus({ preventScroll: true });
    }
}

function closeFormModal() {
    window.bootstrap.Modal.getInstance(document.getElementById('create_update_modal'))?.hide();
}

// Saved over JS so a rejected field keeps the modal (and what was typed in it)
// open, instead of reloading the page and losing both.
form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFormErrors();

    submitButton.disabled = true;
    const submitLabel = submitButton.innerHTML;
    submitButton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Saving...';

    try {
        await axios.post(form.action, new FormData(form), {
            headers: { Accept: 'application/json' },
        });

        closeFormModal();
        window.location.reload();
    } catch (error) {
        if (error.response?.status === 422) {
            showFormErrors(error.response.data.errors ?? {});
        } else {
            console.error('Skill save failed:', error);
            Swal.fire('Error!', 'The skill info could not be saved.', 'error');
        }
    } finally {
        submitButton.disabled = false;
        submitButton.innerHTML = submitLabel;
    }
});

$(function () {
    $("#sortable-skill").sortable({
        handle: '.ti-arrows-move',
        update: function (event, ui) {
            const order = [];
            $('#sortable-skill tr').each(function (index, element) {
                order.push({
                    id: $(element).data('id'),
                    sequence: index + 1
                });
            });

            // Get CSRF token from meta tag (set in blade layout)
            const token = document.querySelector('meta[name="csrf-token"]').getAttribute('content');

            // Send via Axios
            axios.post(route('element.skill.sequence'), {
                order: order
            }, {
                headers: {
                    'X-CSRF-TOKEN': token,
                    'Content-Type': 'application/json'
                }
            })
                .then(response => {
                    Swal.fire('Updated!', 'Skill order updated successfully.', 'success');
                })
                .catch(error => {
                    console.error(error);
                    Swal.fire('Error!', 'Could not update order.', 'error');
                });
        }
    });
});

$(document).on('click', '.btn-edit', function () {
    const skill_id = $(this).data('skill_id');

    axios.get(route('element.skill.edit', skill_id))
        .then(response => {
            const data = response.data;

            // Fill form fields
            $('#skill_id').val(data.id);
            $('#skill_title').val(data.skill_title);
            $('#skill_status').val(data.skill_status == 1 ? 1 : 0);
            setScore(data.skill_score);

            clearFormErrors();
            resetLogoRemoval();

            // A picked file from an earlier open must not ride along; the stored
            // logo is shown separately and is only replaced by a new pick.
            skillPond?.removeFiles();
            setCurrentLogo(data.skill_logo ? data.skill_logo_url : '');

            // Set Quill editor content
            const htmlContent = data.skill_details || '';
            if (myQuill) {
                myQuill.root.innerHTML = htmlContent;
            }
            $('#skill_details_hidden').val(htmlContent);

            // Update form
            const form = document.getElementById('create_update_form');
            form.action = route('element.skill.update');
            document.getElementById('create_update_form_method').value = 'PUT';
            document.getElementById('create_update_modal_title').innerHTML = 'Update skill info';

            // Show modal
            const modalElement = document.getElementById('create_update_modal');
            const modal = new window.bootstrap.Modal(modalElement);
            modal.show();
        })
        .catch(error => {
            console.error("Failed to load skill data:", error);
            Swal.fire('Error!', 'Could not fetch skill data.', 'error');
        });
});

$('#create_update_modal').on('hidden.bs.modal', function () {
    $('#create_update_form')[0].reset();
    $('#create_update_form').attr('action', route('element.skill.store'));
    $('#create_update_form_method').val('POST');
    $('#skill_id').val('');
    if (myQuill) {
        myQuill.root.innerHTML = '';
    }
    $('#skill_details_hidden').val('');
    // FilePond keeps files in sync with the input, so a closed modal must drop
    // them or the next create would resubmit the previous pick.
    skillPond?.removeFiles();
    setCurrentLogo('');
    resetLogoRemoval();
    clearFormErrors();
    setScore(DEFAULT_SCORE);
    statusInput.value = '1';
    document.getElementById('create_update_modal_title').innerHTML = 'Create skill info';
});

document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll('.btn-delete').forEach(button => {
        button.addEventListener('click', function () {
            const skill_id = this.getAttribute('data-skill_id');

            Swal.fire({
                title: 'Are you sure?',
                text: "This action cannot be undone!",
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: '#d33',
                cancelButtonColor: '#3085d6',
                confirmButtonText: 'Yes, delete it!',
                reverseButtons: true
            }).then((result) => {
                if (result.isConfirmed) {
                    window.location.href =
                        route('element.skill.delete', skill_id);

                }
            });
        });
    });
});
