<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;

class ServiceInfo extends Model
{
    use HasFactory, HasUuids;

    protected $table = 'service_infos';

    protected $keyType = 'string';

    public $incrementing = false;

    /**
     * The attributes that are mass assignable.
     */
    protected $fillable = [
        'service_slug',
        'service_title',
        'service_subtitle',
        'service_icon',
        'profile_image',
        'cover_image',
        'service_details',
        'service_status',
        'service_sequence',
    ];

    /**
     * The attributes that should be cast.
     */
    protected $casts = [
        'service_status' => 'boolean', // 1=true, 0=false
        'service_sequence' => 'integer',
    ];

    /*
    |--------------------------------------------------------------------------
    | Boot Logic (Auto-Slug)
    |--------------------------------------------------------------------------
    */
    protected static function booted()
    {
        static::creating(function ($model) {
            // Generate slug from title
            if (empty($model->service_slug)) {
                $model->service_slug = static::generateUniqueSlug($model->service_title);
            }

            // Auto User ID
            if (Auth::check()) {
                $model->updated_by = Auth::id();
            }

            // Auto Sequence
            if (is_null($model->service_sequence)) {
                $model->service_sequence = static::max('service_sequence') + 1;
            }

            // Auto Status
            if (is_null($model->service_status)) {
                $model->service_status = true;
            }
        });

        static::updating(function ($model) {
            // Generate slug from title
            if ($model->isDirty('service_title') && empty($model->service_slug)) {
                $model->service_slug = static::generateUniqueSlug($model->service_title, $model->id);
            }

            // Auto User ID
            if (Auth::check()) {
                $model->updated_by = Auth::id();
            }
        });
    }

    /*
    |--------------------------------------------------------------------------
    | Relationships
    |--------------------------------------------------------------------------
    */

    public function skills(): BelongsToMany
    {
        return $this->belongsToMany(SkillInfo::class, 'service_skill_infos', 'service_id', 'skill_id');
    }

    /**
     * The process steps shown on the public service-details page.
     */
    public function processes(): HasMany
    {
        return $this->hasMany(ProcessInfo::class, 'service_id')->orderBy('sequence');
    }

    /**
     * The public projects that belong to this service.
     */
    public function projects(): HasMany
    {
        return $this->hasMany(ProjectInfo::class, 'service_id');
    }

    public function services(): BelongsToMany
    {
        return $this->belongsToMany(ServiceInfo::class, 'service_skill_infos', 'skill_id', 'service_id');
    }

    public function updatedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }

    /*
    |--------------------------------------------------------------------------
    | Attributes
    |--------------------------------------------------------------------------
    */

    protected function serviceIconUrl(): Attribute
    {
        return Attribute::make(
            get: fn () => $this->service_icon
                ? asset('storage/'.$this->service_icon)
                : asset('static/module/service.png')
        );
    }

    protected function serviceProfileUrl(): Attribute
    {
        return Attribute::make(
            get: fn () => $this->profile_image
                ? asset('storage/'.$this->profile_image)
                : asset('static/module/service.png')
        );
    }

    protected function serviceCoverUrl(): Attribute
    {
        // A cover has an aspect ratio, so it falls back to its own placeholder
        // instead of the square icon. An empty string here would render as
        // `src="<base url>"` on the public service-details page.
        return Attribute::make(
            get: fn () => $this->cover_image
                ? asset('storage/'.$this->cover_image)
                : asset('static/module/service-cover.png')
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Scopes
    |--------------------------------------------------------------------------
    */

    /**
     * Get only active ones.
     * Usage: ServiceInfo::active()->get();
     */
    public function scopeActive($query)
    {
        return $query->where('service_status', true);
    }

    /**
     * Order by sequence.
     * Usage: ServiceInfo::sorted()->get();
     */
    public function scopeSorted($query)
    {
        return $query->orderBy('service_sequence', 'asc');
    }

    /**
     * Custom function to generate unique slugs
     */
    public static function generateUniqueSlug($title, $ignoreId = null)
    {
        $originalSlug = Str::slug($title);
        $slug = $originalSlug;
        $count = 1;
        while (static::where('service_slug', $slug)->where('id', '!=', $ignoreId)->exists()) {
            $slug = $originalSlug.'-'.$count;
            $count++;
        }

        return $slug;
    }
}
