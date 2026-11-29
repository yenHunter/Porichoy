<?php

namespace App\Services\Skill;

use App\Http\Requests\Admin\Skill\StoreSkillRequest;
use App\Http\Requests\Admin\Skill\UpdateSkillRequest;
use App\Http\Requests\Admin\Skill\UpdateSkillSequenceRequest;
use App\Models\SkillInfo;
use App\Traits\UserLogTrait;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Intervention\Image\Laravel\Facades\Image;

class SkillService
{
    use UserLogTrait;

    /**
     * Logo storage directory (on the 'public' disk) and geometry.
     */
    private const LOGO_DIR = 'uploads/skill';

    private const LOGO_WIDTH = 300;

    /**
     * Score used when the form submits none (the slider's own start value).
     * The column default (100) stays for records created elsewhere.
     */
    private const DEFAULT_SCORE = 40;

    /**
     * Data for the skill element admin view.
     *
     * @return array<string, Collection>
     */
    public function viewData(): array
    {
        return [
            'skill_list' => SkillInfo::sorted()->get(),
        ];
    }

    /**
     * Store a newly created skill record.
     *
     * @param  StoreSkillRequest  $request  Validated payload
     * @return SkillInfo The created model
     */
    public function store(StoreSkillRequest $request): SkillInfo
    {
        $skill = new SkillInfo;
        $skill->skill_title = $request->skill_title;
        $skill->skill_logo = $this->storeLogo($request);
        $skill->skill_score = $request->filled('skill_score')
            ? $request->skill_score
            : self::DEFAULT_SCORE;
        $skill->skill_details = $request->skill_details;
        $skill->skill_status = $request->skill_status;
        $skill->save();

        $this->logUserActivity('Skill', 'New record created');

        return $skill;
    }

    /**
     * Find one record plus the logo URL the edit form reads back.
     *
     * @return array<string, mixed>|null
     */
    public function findForEdit(string $skill_id): ?array
    {
        $skill = SkillInfo::where('id', $skill_id)->first();

        if ($skill === null) {
            return null;
        }

        return $skill->toArray() + [
            'skill_logo_url' => $skill->skill_logo_url,
        ];
    }

    /**
     * Update an existing skill record (and replace or remove the logo).
     *
     * @param  UpdateSkillRequest  $request  Validated payload
     * @return SkillInfo The updated model
     *
     * @throws ModelNotFoundException
     */
    public function update(UpdateSkillRequest $request): SkillInfo
    {
        $skill = SkillInfo::findOrFail($request->skill_id);

        if ($request->hasFile('skill_logo')) {
            // Store the replacement before dropping the old file, so a failed
            // conversion cannot leave the record without a logo. A picked file
            // also wins over a removal request.
            $new_logo = $this->storeLogo($request);

            $this->deleteLogo($skill);

            $skill->skill_logo = $new_logo;
        } elseif ($request->boolean('remove_skill_logo')) {
            $this->deleteLogo($skill);

            $skill->skill_logo = null;
        }

        $skill->fill([
            'skill_title' => $request->skill_title,
            // Omitted score and status keep the stored values instead of
            // writing null into a column that cannot hold one.
            'skill_score' => $request->filled('skill_score')
                ? $request->skill_score
                : $skill->skill_score,
            'skill_details' => $request->skill_details,
            'skill_status' => $request->has('skill_status')
                ? $request->skill_status
                : $skill->skill_status,
        ]);
        $skill->save();

        $this->logUserActivity('Skill', 'Existing record updated');

        return $skill;
    }

    /**
     * Delete a skill record (and its stored logo).
     *
     * @throws ModelNotFoundException
     */
    public function delete(string $skill_id): void
    {
        $skill = SkillInfo::findOrFail($skill_id);

        $this->deleteLogo($skill);

        $skill->delete();

        $this->logUserActivity('Skill', 'Existing record deleted');
    }

    /**
     * Reorder (sequence-update) skill records from a drag-sort payload.
     */
    public function updateSequence(UpdateSkillSequenceRequest $request): void
    {
        foreach ($request->input('order', []) as $item) {
            SkillInfo::where('id', $item['id'])
                ->update(['skill_sequence' => $item['sequence']]);
        }
    }

    /*
    |--------------------------------------------------------------------------
    | Internals
    |--------------------------------------------------------------------------
    */

    /**
     * Persist an uploaded skill logo (rescaled, re-coded as WebP).
     */
    private function storeLogo(StoreSkillRequest|UpdateSkillRequest $request): ?string
    {
        if (! $request->hasFile('skill_logo')) {
            return null;
        }

        $file = $request->file('skill_logo');
        $filename = Str::uuid().'.webp';
        $path = self::LOGO_DIR.'/'.$filename;

        $image = Image::read($file);
        $image->scale(width: self::LOGO_WIDTH);

        Storage::disk('public')->put($path, $image->toWebp(80));

        return $path;
    }

    /**
     * Remove a stored logo from disk (silently no-ops when absent).
     */
    private function deleteLogo(SkillInfo $skill): void
    {
        if ($skill->skill_logo && Storage::disk('public')->exists($skill->skill_logo)) {
            Storage::disk('public')->delete($skill->skill_logo);
        }
    }
}
