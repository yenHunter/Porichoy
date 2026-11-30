import DataTable from "datatables.net";
import 'datatables.net-bs5'
import 'datatables.net-responsive'
import 'datatables.net-responsive-bs5'

import 'jquery-ui-dist/jquery-ui';
import axios from 'axios';
import Swal from 'sweetalert2';
import { route } from 'ziggy-js';

// The rating a new testimonial starts at. The blade renders the same value, so
// a closed and reopened modal agrees with the one the user first sees.
const DEFAULT_REVIEW = 5;

const form = document.getElementById('create_update_form');
const submitButton = form.querySelector('button[type="submit"]');
const reviewInput = document.getElementById('testimonial_review');
const statusInput = document.getElementById('testimonial_status');

new DataTable('[data-tables="basic"]', {
    language: {
        paginate: {
            first: '<i class="ti ti-chevrons-left"></i>',
            previous: '<i class="ti ti-chevron-left"></i>',
            next: '<i class="ti ti-chevron-right"></i>',
            last: '<i class="ti ti-chevrons-right"></i>',
        },
    },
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

    const holder = input.closest('.col-lg-12') || input.closest('.col-lg-6') || input.parentElement;
    const feedback = document.createElement('div');
    feedback.className = 'invalid-feedback d-block';
    feedback.dataset.fieldError = 'true';
    feedback.textContent = message;
    holder.appendChild(feedback);
}

function clearFieldError(input) {
    input.classList.remove('is-invalid');

    const holder = input.closest('.col-lg-12') || input.closest('.col-lg-6') || input.parentElement;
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
            console.error('Testimonial save failed:', error);
            Swal.fire('Error!', 'The testimonial could not be saved.', 'error');
        }
    } finally {
        submitButton.disabled = false;
        submitButton.innerHTML = submitLabel;
    }
});

$(function () {
    $("#sortable-testimonial").sortable({
        handle: '.ti-arrows-move',
        update: function (event, ui) {
            const order = [];
            $('#sortable-testimonial tr').each(function (index, element) {
                order.push({
                    id: $(element).data('id'),
                    sequence: index + 1
                });
            });

            const token = document.querySelector('meta[name="csrf-token"]').getAttribute('content');

            axios.post(route('element.testimonial.sequence'), {
                order: order
            }, {
                headers: {
                    'X-CSRF-TOKEN': token,
                    'Content-Type': 'application/json'
                }
            })
                .then(response => {
                    Swal.fire('Updated!', 'Testimonial order updated successfully.', 'success');
                })
                .catch(error => {
                    console.error(error);
                    Swal.fire('Error!', 'Could not update order.', 'error');
                });
        }
    });
});

$(document).on('click', '.btn-edit', function () {
    const testimonial_id = $(this).data('testimonial_id');

    axios.get(route('element.testimonial.edit', testimonial_id))
        .then(response => {
            const data = response.data;

            // Fill form fields. The service sends the status as 0/1 and the
            // review as an integer, so the control values need no guessing.
            $('#testimonial_id').val(data.id);
            $('#client_id').val(data.client_id);
            $('#testimonial_title').val(data.testimonial_title);
            reviewInput.value = data.testimonial_review;
            $('#testimonial_details').val(data.testimonial_details);
            statusInput.value = String(data.testimonial_status);

            // A rejection from the previous save must not follow the new record.
            clearFormErrors();

            form.action = route('element.testimonial.update');
            document.getElementById('create_update_form_method').value = 'PUT';
            document.getElementById('create_update_modal_title').innerHTML = 'Update testimonial info';

            const modalElement = document.getElementById('create_update_modal');
            const modal = new window.bootstrap.Modal(modalElement);
            modal.show();
        })
        .catch(error => {
            console.error("Failed to load testimonial data:", error);
            Swal.fire('Error!', 'Could not fetch testimonial data.', 'error');
        });
});

$('#create_update_modal').on('hidden.bs.modal', function () {
    form.reset();
    $(form).attr('action', route('element.testimonial.store'));
    $('#create_update_form_method').val('POST');
    $('#testimonial_id').val('');
    // form.reset() restores the blade's defaults; set them explicitly as well
    // so a value typed before the reset cannot survive it.
    reviewInput.value = DEFAULT_REVIEW;
    statusInput.value = '1';
    clearFormErrors();
    document.getElementById('create_update_modal_title').innerHTML = 'Create testimonial info';
});

document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll('.btn-delete').forEach(button => {
        button.addEventListener('click', function () {
            const testimonial_id = this.getAttribute('data-testimonial_id');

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
                    window.location.href = route('element.testimonial.delete', testimonial_id);
                }
            });
        });
    });
});
