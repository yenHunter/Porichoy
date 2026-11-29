<?php

namespace Tests\Feature\Admin\Elements;

use App\Models\ServiceInfo;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Support\AdminModuleContract;
use Tests\TestCase;

class ServiceTest extends TestCase
{
    use AdminModuleContract;

    protected function modulePrefix(): string
    {
        return 'element.service';
    }

    protected function moduleIdField(): string
    {
        return 'service_id';
    }

    protected function moduleModel(): string
    {
        return ServiceInfo::class;
    }

    protected function moduleTitleField(): string
    {
        return 'service_title';
    }

    protected function moduleSequenceColumn(): string
    {
        return 'service_sequence';
    }

    protected function modulePayload(): array
    {
        return [
            'service_title' => 'Branding',
        ];
    }

    protected function moduleRequiredFields(): array
    {
        return ['service_title'];
    }

    protected function moduleUpdatedTitle(): string
    {
        return 'Branding & Identity';
    }

    public function test_a_non_image_service_icon_is_rejected(): void
    {
        $this->actingAs($this->adminUser());

        $this->post(route('element.service.store'), array_merge($this->modulePayload(), [
            'service_icon' => UploadedFile::fake()->create('icon.pdf', 20, 'application/pdf'),
        ]))->assertSessionHasErrors(['service_icon']);
    }

    public function test_the_service_skills_must_be_a_list(): void
    {
        $this->actingAs($this->adminUser());

        $this->post(route('element.service.store'), array_merge($this->modulePayload(), [
            'service_skills' => 'not-a-list',
        ]))->assertSessionHasErrors(['service_skills']);
    }

    public function test_the_images_are_stored_as_webp_and_replacing_one_deletes_the_old_file(): void
    {
        $record = $this->createModuleRecord([
            'service_icon' => UploadedFile::fake()->image('icon.png', 300, 300),
        ]);

        $old = (string) $record->service_icon;

        $this->assertStringStartsWith('uploads/service/icon/', $old);
        $this->assertStringEndsWith('.webp', $old);
        Storage::disk('public')->assertExists($old);

        $this->put(route('element.service.update'), array_merge($this->modulePayload(), [
            'service_id' => $record->getKey(),
            'service_icon' => UploadedFile::fake()->image('new-icon.png', 300, 300),
        ]))->assertSessionHasNoErrors();

        $record->refresh();

        $this->assertNotSame($old, $record->service_icon);
        Storage::disk('public')->assertMissing($old);
        Storage::disk('public')->assertExists($record->service_icon);
    }

    public function test_the_edit_payload_exposes_all_three_image_urls(): void
    {
        $record = $this->createModuleRecord([
            'service_icon' => UploadedFile::fake()->image('icon.png', 300, 300),
            'profile_image' => UploadedFile::fake()->image('profile.png', 300, 300),
            'cover_image' => UploadedFile::fake()->image('cover.png', 1200, 675),
        ]);

        $this->get(route('element.service.edit', $record->getKey()))
            ->assertOk()
            ->assertJsonPath('service_icon_url', asset('storage/'.$record->service_icon))
            ->assertJsonPath('profile_image_url', asset('storage/'.$record->profile_image))
            ->assertJsonPath('cover_image_url', asset('storage/'.$record->cover_image))
            ->assertJsonPath('service_skills', []);
    }

    /**
     * Saving an edit without touching an image must not clear it: the file
     * inputs send nothing and no removal is queued.
     */
    public function test_an_update_without_new_images_keeps_the_stored_ones(): void
    {
        $record = $this->createModuleRecord([
            'service_icon' => UploadedFile::fake()->image('icon.png', 300, 300),
            'profile_image' => UploadedFile::fake()->image('profile.png', 300, 300),
            'cover_image' => UploadedFile::fake()->image('cover.png', 1200, 675),
        ]);

        $stored = [
            'service_icon' => (string) $record->service_icon,
            'profile_image' => (string) $record->profile_image,
            'cover_image' => (string) $record->cover_image,
        ];

        $this->put(route('element.service.update'), array_merge($this->modulePayload(), [
            'service_id' => $record->getKey(),
        ]))->assertSessionHasNoErrors();

        $record->refresh();

        foreach ($stored as $field => $path) {
            $this->assertSame($path, $record->{$field});
            Storage::disk('public')->assertExists($path);
        }
    }

    public function test_each_stored_image_can_be_removed_and_falls_back_to_a_placeholder(): void
    {
        $record = $this->createModuleRecord([
            'service_icon' => UploadedFile::fake()->image('icon.png', 300, 300),
            'profile_image' => UploadedFile::fake()->image('profile.png', 300, 300),
            'cover_image' => UploadedFile::fake()->image('cover.png', 1200, 675),
        ]);

        $stored = [
            'service_icon' => (string) $record->service_icon,
            'profile_image' => (string) $record->profile_image,
            'cover_image' => (string) $record->cover_image,
        ];

        $this->put(route('element.service.update'), array_merge($this->modulePayload(), [
            'service_id' => $record->getKey(),
            'remove_service_icon' => '1',
            'remove_profile_image' => '1',
            'remove_cover_image' => '1',
        ]))->assertSessionHasNoErrors();

        $record->refresh();

        foreach (array_keys($stored) as $field) {
            $this->assertNull($record->{$field});
            Storage::disk('public')->assertMissing($stored[$field]);
        }

        $this->assertSame(asset('static/module/service.png'), $record->service_icon_url);
        $this->assertSame(asset('static/module/service.png'), $record->service_profile_url);
        $this->assertSame(asset('static/module/service-cover.png'), $record->service_cover_url);
    }

    /**
     * A picked file wins over a removal request in the same payload.
     */
    public function test_a_picked_image_wins_over_a_removal_request(): void
    {
        $record = $this->createModuleRecord([
            'cover_image' => UploadedFile::fake()->image('cover.png', 1200, 675),
        ]);

        $old = (string) $record->cover_image;

        $this->put(route('element.service.update'), array_merge($this->modulePayload(), [
            'service_id' => $record->getKey(),
            'remove_cover_image' => '1',
            'cover_image' => UploadedFile::fake()->image('new-cover.png', 1200, 675),
        ]))->assertSessionHasNoErrors();

        $record->refresh();

        $this->assertNotSame($old, $record->cover_image);
        $this->assertNotNull($record->cover_image);
        Storage::disk('public')->assertMissing($old);
        Storage::disk('public')->assertExists($record->cover_image);
    }

    public function test_deleting_a_record_deletes_its_images(): void
    {
        $record = $this->createModuleRecord([
            'service_icon' => UploadedFile::fake()->image('icon.png', 300, 300),
            'profile_image' => UploadedFile::fake()->image('profile.png', 300, 300),
            'cover_image' => UploadedFile::fake()->image('cover.png', 1200, 675),
        ]);

        $stored = [
            (string) $record->service_icon,
            (string) $record->profile_image,
            (string) $record->cover_image,
        ];

        $this->get(route('element.service.delete', $record->getKey()))->assertRedirect();

        foreach ($stored as $path) {
            Storage::disk('public')->assertMissing($path);
        }
    }

    public function test_a_json_store_flashes_and_returns_the_message(): void
    {
        $this->actingAs($this->adminUser());
        Storage::fake('public');

        $this->postJson(route('element.service.store'), [
            'service_title' => 'Branding',
        ])
            ->assertOk()
            ->assertJson(['message' => 'Service added successfully.']);

        $this->assertSame('Service added successfully.', session('success'));
        $this->assertDatabaseCount('service_infos', 1);
    }

    public function test_a_json_validation_failure_returns_422_with_the_field(): void
    {
        $this->actingAs($this->adminUser());

        $this->postJson(route('element.service.store'), [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['service_title']);
    }

    public function test_the_image_errors_read_as_field_names(): void
    {
        $this->actingAs($this->adminUser());

        $this->postJson(route('element.service.store'), array_merge($this->modulePayload(), [
            'cover_image' => UploadedFile::fake()->create('cover.pdf', 20, 'application/pdf'),
        ]))
            ->assertStatus(422)
            ->assertJsonPath(
                'errors.cover_image.0',
                'The cover image field must be an image.'
            );
    }
}
