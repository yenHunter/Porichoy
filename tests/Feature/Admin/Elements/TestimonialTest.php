<?php

namespace Tests\Feature\Admin\Elements;

use App\Models\TestimonialInfo;
use Illuminate\Support\Str;
use Tests\Support\AdminModuleContract;
use Tests\TestCase;

class TestimonialTest extends TestCase
{
    use AdminModuleContract;

    protected function modulePrefix(): string
    {
        return 'element.testimonial';
    }

    protected function moduleIdField(): string
    {
        return 'testimonial_id';
    }

    protected function moduleModel(): string
    {
        return TestimonialInfo::class;
    }

    protected function moduleTitleField(): string
    {
        return 'testimonial_title';
    }

    protected function moduleSequenceColumn(): string
    {
        return 'testimonial_sequence';
    }

    protected function modulePayload(): array
    {
        return [
            'client_id' => $this->clientRecord()->getKey(),
            'testimonial_title' => 'Great work',
            'testimonial_details' => 'They delivered on time.',
            'testimonial_review' => 5,
        ];
    }

    protected function moduleRequiredFields(): array
    {
        return ['client_id', 'testimonial_title', 'testimonial_details', 'testimonial_review'];
    }

    protected function moduleUpdatedTitle(): string
    {
        return 'Outstanding work';
    }

    public function test_the_client_must_exist(): void
    {
        $this->actingAs($this->adminUser());

        $this->post(route('element.testimonial.store'), array_merge($this->modulePayload(), [
            'client_id' => (string) Str::uuid(),
        ]))->assertSessionHasErrors(['client_id']);
    }

    public function test_the_review_is_between_one_and_five(): void
    {
        $this->actingAs($this->adminUser());

        foreach ([0, 6] as $score) {
            $this->post(route('element.testimonial.store'), array_merge($this->modulePayload(), [
                'testimonial_review' => $score,
            ]))->assertSessionHasErrors(['testimonial_review']);
        }
    }

    public function test_the_store_endpoint_answers_json_and_flashes_the_message(): void
    {
        $this->actingAs($this->adminUser());

        $this->postJson(route('element.testimonial.store'), $this->modulePayload())
            ->assertOk()
            ->assertJson(['message' => 'Testimonial added successfully.'])
            ->assertSessionHas('success', 'Testimonial added successfully.');
    }

    public function test_the_update_endpoint_answers_json_and_flashes_the_message(): void
    {
        $record = $this->createModuleRecord();

        $this->putJson(route('element.testimonial.update'), array_merge($this->modulePayload(), [
            $this->moduleIdField() => $record->getKey(),
            'testimonial_title' => 'Updated over JS',
        ]))
            ->assertOk()
            ->assertJson(['message' => 'Testimonial updated'])
            ->assertSessionHas('success', 'Testimonial updated');

        $this->assertSame('Updated over JS', $record->refresh()->testimonial_title);
    }

    public function test_json_validation_failures_return_422_with_the_field_keys(): void
    {
        $this->actingAs($this->adminUser());

        $this->postJson(route('element.testimonial.store'), array_merge($this->modulePayload(), [
            'testimonial_title' => str_repeat('X', 260),
            'testimonial_review' => 9,
        ]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['testimonial_title', 'testimonial_review']);
    }

    public function test_the_edit_payload_coerces_the_status_and_the_review(): void
    {
        $record = $this->createModuleRecord();
        $record->testimonial_status = false;
        $record->save();

        $this->getJson(route('element.testimonial.edit', $record->getKey()))
            ->assertOk()
            ->assertJsonPath('testimonial_status', 0)
            ->assertJsonPath('testimonial_review', 5)
            ->assertJsonPath('testimonial_title', 'Great work');
    }

    public function test_a_record_created_without_a_status_is_active(): void
    {
        // modulePayload() never sends a status: the model has to supply one.
        $record = $this->createModuleRecord();

        $this->assertTrue($record->testimonial_status);
    }

    public function test_a_status_omitted_on_update_keeps_the_stored_value(): void
    {
        $record = $this->createModuleRecord();
        $record->testimonial_status = false;
        $record->save();

        $payload = $this->modulePayload();
        unset($payload['testimonial_status']);

        $this->actingAs($this->adminUser())
            ->put(route('element.testimonial.update'), array_merge($payload, [
                $this->moduleIdField() => $record->getKey(),
            ]))
            ->assertSessionHasNoErrors();

        $this->assertFalse($record->refresh()->testimonial_status);
    }

    public function test_the_review_is_exposed_as_a_percentage_and_a_star_rating(): void
    {
        $record = $this->createModuleRecord();

        $this->assertSame(100, $record->review_percentage);
        $this->assertSame(5, $record->star_rating);
    }
}
