<?php

namespace Tests\Feature\Admin\Elements;

use App\Models\SkillInfo;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Support\AdminModuleContract;
use Tests\TestCase;

class SkillTest extends TestCase
{
    use AdminModuleContract;

    protected function modulePrefix(): string
    {
        return 'element.skill';
    }

    protected function moduleIdField(): string
    {
        return 'skill_id';
    }

    protected function moduleModel(): string
    {
        return SkillInfo::class;
    }

    protected function moduleTitleField(): string
    {
        return 'skill_title';
    }

    protected function moduleSequenceColumn(): string
    {
        return 'skill_sequence';
    }

    protected function modulePayload(): array
    {
        return [
            'skill_title' => 'Laravel',
            'skill_score' => 90,
        ];
    }

    protected function moduleRequiredFields(): array
    {
        return ['skill_title'];
    }

    protected function moduleUpdatedTitle(): string
    {
        return 'Laravel 12';
    }

    public function test_the_score_must_be_numeric(): void
    {
        $this->actingAs($this->adminUser());

        $this->post(route('element.skill.store'), array_merge($this->modulePayload(), [
            'skill_score' => 'expert',
        ]))->assertSessionHasErrors(['skill_score']);
    }

    public function test_a_non_image_skill_logo_is_rejected(): void
    {
        $this->actingAs($this->adminUser());

        $this->post(route('element.skill.store'), array_merge($this->modulePayload(), [
            'skill_logo' => UploadedFile::fake()->create('laravel.pdf', 20, 'application/pdf'),
        ]))->assertSessionHasErrors(['skill_logo']);
    }

    public function test_the_score_cannot_exceed_one_hundred(): void
    {
        $this->actingAs($this->adminUser());

        $this->post(route('element.skill.store'), array_merge($this->modulePayload(), [
            'skill_score' => 120,
        ]))->assertSessionHasErrors(['skill_score']);
    }

    /**
     * A payload without a score must not write null into a NOT NULL column; it
     * takes the column default instead, so a blank form and a blank insert
     * agree.
     */
    public function test_a_record_without_a_score_keeps_the_default(): void
    {
        Storage::fake('public');
        $this->actingAs($this->adminUser());

        $payload = $this->modulePayload();
        unset($payload['skill_score']);

        $this->post(route('element.skill.store'), $payload)
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $score = (float) SkillInfo::query()->firstOrFail()->skill_score;

        // 100 is the `skill_score` column default in the migration.
        $this->assertSame(100.0, $score);
        $this->assertSame(SkillInfo::DEFAULT_SCORE, (int) $score);
    }

    public function test_the_skill_logo_is_stored_as_webp(): void
    {
        $record = $this->createModuleRecord([
            'skill_logo' => UploadedFile::fake()->image('logo.png', 600, 600),
        ]);

        $this->assertStringStartsWith('uploads/skill/', (string) $record->skill_logo);
        $this->assertStringEndsWith('.webp', (string) $record->skill_logo);
        Storage::disk('public')->assertExists($record->skill_logo);
    }

    public function test_the_stored_logo_can_be_removed_without_a_replacement(): void
    {
        $record = $this->createModuleRecord([
            'skill_logo' => UploadedFile::fake()->image('logo.png', 120, 120),
        ]);

        $stored = (string) $record->skill_logo;

        $this->put(route('element.skill.update'), array_merge($this->modulePayload(), [
            'skill_id' => $record->getKey(),
            'remove_skill_logo' => '1',
        ]))
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $this->assertNull($record->refresh()->skill_logo);
        Storage::disk('public')->assertMissing($stored);
    }

    public function test_a_picked_logo_wins_over_a_removal_request(): void
    {
        $record = $this->createModuleRecord([
            'skill_logo' => UploadedFile::fake()->image('first.png', 120, 120),
        ]);

        $old_logo = (string) $record->skill_logo;

        $this->put(route('element.skill.update'), array_merge($this->modulePayload(), [
            'skill_id' => $record->getKey(),
            'skill_logo' => UploadedFile::fake()->image('second.png', 120, 120),
            'remove_skill_logo' => '1',
        ]))->assertSessionHasNoErrors();

        $record->refresh();

        $this->assertNotNull($record->skill_logo);
        $this->assertNotSame($old_logo, $record->skill_logo);
        Storage::disk('public')->assertMissing($old_logo);
        Storage::disk('public')->assertExists($record->skill_logo);
    }

    public function test_deleting_a_record_removes_its_logo_file(): void
    {
        $record = $this->createModuleRecord([
            'skill_logo' => UploadedFile::fake()->image('logo.png', 120, 120),
        ]);

        $stored = (string) $record->skill_logo;

        $this->get(route('element.skill.delete', $record->getKey()))->assertRedirect();

        Storage::disk('public')->assertMissing($stored);
    }

    public function test_the_edit_payload_exposes_the_stored_logo_url(): void
    {
        $record = $this->createModuleRecord([
            'skill_logo' => UploadedFile::fake()->image('logo.png', 120, 120),
        ]);

        $this->get(route('element.skill.edit', $record->getKey()))
            ->assertOk()
            ->assertJsonPath('skill_logo_url', asset('storage/'.$record->skill_logo));
    }

    /**
     * Without a logo the edit payload still carries the fallback the table and
     * the themes render, so the modal never shows a broken image.
     */
    public function test_the_edit_payload_falls_back_to_the_placeholder_logo(): void
    {
        $record = $this->createModuleRecord();

        $this->get(route('element.skill.edit', $record->getKey()))
            ->assertOk()
            ->assertJsonPath('skill_logo_url', asset('static/module/skill.png'));
    }

    public function test_a_json_store_flashes_and_returns_the_message(): void
    {
        Storage::fake('public');
        $this->actingAs($this->adminUser());

        $this->postJson(route('element.skill.store'), $this->modulePayload())
            ->assertOk()
            ->assertJson(['message' => 'Skill added successfully.']);

        $this->assertSame('Skill added successfully.', session('success'));
        $this->assertDatabaseCount('skill_infos', 1);
    }

    public function test_a_json_update_flashes_and_returns_the_message(): void
    {
        $record = $this->createModuleRecord();

        $this->putJson(route('element.skill.update'), array_merge($this->modulePayload(), [
            'skill_id' => $record->getKey(),
            'skill_title' => 'Laravel 12',
        ]))
            ->assertOk()
            ->assertJson(['message' => 'Skill info updated']);

        $this->assertSame('Skill info updated', session('success'));
        $this->assertSame('Laravel 12', $record->refresh()->skill_title);
    }

    public function test_a_json_validation_failure_returns_422_with_the_field(): void
    {
        $this->actingAs($this->adminUser());

        $this->postJson(route('element.skill.store'), ['skill_title' => str_repeat('a', 300)])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['skill_title']);
    }
}
