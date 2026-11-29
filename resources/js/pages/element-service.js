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

import Choices from 'choices.js'

document.addEventListener("DOMContentLoaded", () => {
    const elements = document.querySelectorAll('[data-choices]');
    if (elements && elements.length > 0) {
        elements.forEach(item => {
            const config = {
                placeholderValue: item.hasAttribute("data-choices-groups") ? "This is a placeholder set in the config" : undefined,
                searchEnabled: item.hasAttribute("data-choices-search-true"),
                removeItemButton: item.hasAttribute("data-choices-removeItem") || item.hasAttribute("data-choices-multiple-remove"),
                shouldSort: !item.hasAttribute("data-choices-sorting-false"),
                maxItemCount: item.getAttribute("data-choices-limit") || undefined,
                duplicateItemsAllowed: !item.hasAttribute("data-choices-text-unique-true"),
                addItems: !item.hasAttribute("data-choices-text-disabled-true")
            };
            const instance = new Choices(item, config);
            if (item.hasAttribute("data-choices-text-disabled-true")) instance.disable();
        });
    }
});

let myQuill;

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

    if (document.getElementById('service-details-editor')) {
        myQuill = new Quill('#service-details-editor', {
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

        // The form submits the hidden input, so the editor has to mirror every
        // change into it (also when the content is set from an edit payload).
        myQuill.on('text-change', function () {
            document.getElementById('service_details_hidden').value = myQuill.root.innerHTML;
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

// The same limits the server enforces, applied to the picked file so a wrong
// type or an oversized image is refused before anything is sent.
const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const TYPE_ERROR = 'must be a JPEG, PNG, GIF or WebP image';

registerPlugin(
    FilePondPluginImagePreview,
    FilePondPluginFileValidateType,
    FilePondPluginFileValidateSize
);

/** The three images the element manages, with the copy each card shows. */
const IMAGE_GROUPS = [
    {
        field: 'service_icon',
        label: 'Icon',
        idle: 'Drag & drop the service icon or <span class="filepond--label-action">Browse</span>',
    },
    {
        field: 'profile_image',
        label: 'Profile image',
        idle: 'Drag & drop the profile image or <span class="filepond--label-action">Browse</span>',
    },
    {
        field: 'cover_image',
        label: 'Cover image',
        idle: 'Drag & drop the cover image or <span class="filepond--label-action">Browse</span>',
    },
];

const form = document.getElementById('create_update_form');
const submitButton = form.querySelector('button[type="submit"]');
const statusInput = document.getElementById('service_status');
const skillsInput = document.getElementById('service_skills');

const groups = IMAGE_GROUPS.map(config => ({
    ...config,
    pond: null,
    url: '',
    card: document.getElementById(`current_${config.field}`),
    image: document.getElementById(`current_${config.field}_image`),
    removeInput: document.getElementById(`remove_${config.field}`),
    removeButton: document.getElementById(`current_${config.field}_remove`),
    removedNotice: document.getElementById(`current_${config.field}_removed`),
    undoButton: document.getElementById(`current_${config.field}_undo`),
}));

groups.forEach(group => {
    const input = form.querySelector(`input[name="${group.field}"]`);

    if (!input) {
        return;
    }

    group.pond = create(input, {
        allowImagePreview: true,
        imagePreviewHeight: 150,
        allowMultiple: false,
        acceptedFileTypes: IMAGE_MIME_TYPES,
        maxFileSize: IMAGE_MAX_BYTES,
        // Report the limit in the same units the help text uses.
        fileSizeBase: 1024,
        instantUpload: false,
        storeAsFile: true,
        labelIdle: group.idle,
        labelFileTypeNotAllowed: `The ${group.label.toLowerCase()} ${TYPE_ERROR}.`,
        labelMaxFileSizeExceeded: `This ${group.label.toLowerCase()} is too large.`,
        labelMaxFileSize: 'The maximum size is {filesize}.',
        // A rejected file stays in the list on its own, so an accepted pick
        // would sit next to it and the field would look like it holds two.
        onaddfile: (error) => {
            if (!error) {
                dropRejectedFiles(group.pond);
                // The new pick replaces the stored image, so the card and any
                // queued removal are no longer relevant.
                resetRemoval(group);
                group.card.classList.add('d-none');
            }
        },
        onremovefile: () => {
            if (group.url && group.removeInput.value !== '1') {
                group.card.classList.remove('d-none');
            }
        },
    });
});

/**
 * Remove files FilePond rejected (wrong type, too large) from the list.
 */
function dropRejectedFiles(pond) {
    pond.getFiles()
        .filter(file => file.status === FileStatus.LOAD_ERROR)
        .forEach(file => pond.removeFile(file));
}

/**
 * Show the image already saved for the record being edited (or hide the card
 * when creating, or when the record has no image yet).
 */
function setCurrentImage(group, url) {
    group.url = url || '';

    if (group.url) {
        group.image.src = group.url;
        group.card.classList.remove('d-none');

        return;
    }

    group.image.removeAttribute('src');
    group.card.classList.add('d-none');
}

/** Clear a queued removal (a new pick or a reset supersedes it). */
function resetRemoval(group) {
    group.removeInput.value = '0';
    group.removedNotice.classList.add('d-none');
}

groups.forEach(group => {
    group.removeButton?.addEventListener('click', () => {
        group.removeInput.value = '1';
        group.card.classList.add('d-none');
        group.removedNotice.classList.remove('d-none');
    });

    group.undoButton?.addEventListener('click', () => {
        resetRemoval(group);

        if (group.url) {
            group.card.classList.remove('d-none');
        }
    });
});

/**
 * Show one validation message under the field it belongs to.
 */
function setFieldError(input, message) {
    clearFieldError(input);

    if (!message) {
        return;
    }

    input.classList.add('is-invalid');

    const holder = input.closest('.col-lg-12') || input.closest('.col-lg-8')
        || input.closest('.col-lg-6') || input.closest('.col-lg-4') || input.parentElement;
    const feedback = document.createElement('div');
    feedback.className = 'invalid-feedback d-block';
    feedback.dataset.fieldError = 'true';
    feedback.textContent = message;
    holder.appendChild(feedback);
}

function clearFieldError(input) {
    input.classList.remove('is-invalid');

    const holder = input.closest('.col-lg-12') || input.closest('.col-lg-8')
        || input.closest('.col-lg-6') || input.closest('.col-lg-4') || input.parentElement;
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
            console.error('Service save failed:', error);
            Swal.fire('Error!', 'The service info could not be saved.', 'error');
        }
    } finally {
        submitButton.disabled = false;
        submitButton.innerHTML = submitLabel;
    }
});

$(function () {
    $("#sortable-service").sortable({
        handle: '.ti-arrows-move',
        update: function (event, ui) {
            const order = [];
            $('#sortable-service tr').each(function (index, element) {
                order.push({
                    id: $(element).data('id'),
                    sequence: index + 1
                });
            });

            // Get CSRF token from meta tag (set in blade layout)
            const token = document.querySelector('meta[name="csrf-token"]').getAttribute('content');

            // Send via Axios
            axios.post(route('element.service.sequence'), {
                order: order
            }, {
                headers: {
                    'X-CSRF-TOKEN': token,
                    'Content-Type': 'application/json'
                }
            })
                .then(response => {
                    Swal.fire('Updated!', 'Service order updated successfully.', 'success');
                })
                .catch(error => {
                    console.error(error);
                    Swal.fire('Error!', 'Could not update order.', 'error');
                });
        }
    });
});

$(document).on('click', '.btn-edit', function () {
    const service_id = $(this).data('service_id');

    axios.get(route('element.service.edit', service_id))
        .then(response => {
            const data = response.data;

            // Fill form fields
            $('#service_id').val(data.id);
            $('#service_title').val(data.service_title);
            $('#service_subtitle').val(data.service_subtitle);
            $('#service_status').val(data.service_status == 1 ? 1 : 0);

            // Set multiple select values
            if (data.service_skills && Array.isArray(data.service_skills)) {
                $(skillsInput).val(data.service_skills);
            } else {
                $(skillsInput).val(null);
            }

            // Set Quill editor content
            const htmlContent = data.service_details || '';
            myQuill.root.innerHTML = htmlContent;
            $('#service_details_hidden').val(htmlContent);

            clearFormErrors();

            // A picked file from an earlier open must not ride along; the stored
            // images are shown separately and are only replaced by a new pick.
            groups.forEach(group => {
                group.pond?.removeFiles();
                resetRemoval(group);
                setCurrentImage(
                    group,
                    data[group.field] ? (data[`${group.field}_url`] || '') : ''
                );
            });

            // Update form
            form.action = route('element.service.update');
            document.getElementById('create_update_form_method').value = 'PUT';
            document.getElementById('create_update_modal_title').innerHTML = 'Update service info';

            // Show modal
            const modalElement = document.getElementById('create_update_modal');
            const modal = new window.bootstrap.Modal(modalElement);
            modal.show();
        })
        .catch(error => {
            console.error("Failed to load service data:", error);
            Swal.fire('Error!', 'Could not fetch service data.', 'error');
        });
});

$('#create_update_modal').on('hidden.bs.modal', function () {
    form.reset();
    form.setAttribute('action', route('element.service.store'));
    document.getElementById('create_update_form_method').value = 'POST';
    document.getElementById('service_id').value = '';
    myQuill.root.innerHTML = '';
    $('#service_details_hidden').val('');
    $(skillsInput).val(null);
    // FilePond keeps files in sync with the input, so a closed modal must drop
    // them or the next create would resubmit the previous picks.
    groups.forEach(group => {
        group.pond?.removeFiles();
        setCurrentImage(group, '');
        resetRemoval(group);
    });
    clearFormErrors();
    statusInput.value = '1';
    document.getElementById('create_update_modal_title').innerHTML = 'Create service info';
});

document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll('.btn-delete').forEach(button => {
        button.addEventListener('click', function () {
            const service_id = this.getAttribute('data-service_id');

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
                        route('element.service.delete', service_id);

                }
            });
        });
    });
});
