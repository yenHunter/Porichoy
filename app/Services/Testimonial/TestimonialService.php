<?php

namespace App\Services\Testimonial;

use App\Http\Requests\Admin\Testimonial\StoreTestimonialRequest;
use App\Http\Requests\Admin\Testimonial\UpdateTestimonialRequest;
use App\Http\Requests\Admin\Testimonial\UpdateTestimonialSequenceRequest;
use App\Models\ClientInfo;
use App\Models\TestimonialInfo;
use App\Traits\UserLogTrait;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;

class TestimonialService
{
    use UserLogTrait;

    /**
     * Data for the testimonial element admin view.
     *
     * @return array<string, Collection>
     */
    public function viewData(): array
    {
        return [
            'testimonial_list' => TestimonialInfo::sorted()->get(),
            'client_list' => ClientInfo::active()->sorted()->get(),
        ];
    }

    /**
     * Store a newly created testimonial.
     *
     * @param  StoreTestimonialRequest  $request  Validated payload
     * @return TestimonialInfo The created model
     */
    public function store(StoreTestimonialRequest $request): TestimonialInfo
    {
        $testimonial = new TestimonialInfo;
        $testimonial->client_id = $request->client_id;
        $testimonial->testimonial_title = $request->testimonial_title;
        $testimonial->testimonial_details = $request->testimonial_details;
        $testimonial->testimonial_review = $request->testimonial_review;
        $testimonial->testimonial_status = $request->testimonial_status;
        $testimonial->save();

        $this->logUserActivity('Testimonial', 'New record created');

        return $testimonial;
    }

    /**
     * Find one record plus the values the edit form reads back.
     *
     * The status is coerced to 0/1 and the review to an integer, so the form's
     * select and number input receive the values they accept rather than a
     * boolean the select would silently ignore.
     *
     * @return array<string, mixed>|null
     */
    public function findForEdit(string $testimonial_id): ?array
    {
        $testimonial = TestimonialInfo::where('id', $testimonial_id)->first();

        if ($testimonial === null) {
            return null;
        }

        return [
            'id' => $testimonial->getKey(),
            'client_id' => $testimonial->client_id,
            'testimonial_title' => $testimonial->testimonial_title,
            'testimonial_details' => $testimonial->testimonial_details,
            'testimonial_review' => (int) $testimonial->testimonial_review,
            'testimonial_status' => $testimonial->testimonial_status ? 1 : 0,
        ];
    }

    /**
     * Update an existing testimonial.
     *
     * @param  UpdateTestimonialRequest  $request  Validated payload
     * @return TestimonialInfo The updated model
     *
     * @throws ModelNotFoundException
     */
    public function update(UpdateTestimonialRequest $request): TestimonialInfo
    {
        $testimonial = TestimonialInfo::findOrFail($request->testimonial_id);

        $testimonial->fill([
            'client_id' => $request->client_id,
            'testimonial_title' => $request->testimonial_title,
            'testimonial_details' => $request->testimonial_details,
            'testimonial_review' => $request->testimonial_review,
            // Omitted status keeps the stored value instead of writing null.
            'testimonial_status' => $request->has('testimonial_status')
                ? $request->testimonial_status
                : $testimonial->testimonial_status,
        ]);
        $testimonial->save();

        $this->logUserActivity('Testimonial', 'Existing record updated');

        return $testimonial;
    }

    /**
     * Delete a testimonial.
     *
     * @throws ModelNotFoundException
     */
    public function delete(string $testimonial_id): void
    {
        $testimonial = TestimonialInfo::findOrFail($testimonial_id);
        $testimonial->delete();

        $this->logUserActivity('Testimonial', 'Existing record deleted');
    }

    /**
     * Reorder (sequence-update) testimonials from a drag-sort payload.
     */
    public function updateSequence(UpdateTestimonialSequenceRequest $request): void
    {
        foreach ($request->input('order', []) as $item) {
            TestimonialInfo::where('id', $item['id'])
                ->update(['testimonial_sequence' => $item['sequence']]);
        }
    }
}
