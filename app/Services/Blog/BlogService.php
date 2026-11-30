<?php

namespace App\Services\Blog;

use App\Http\Requests\Admin\Blog\StoreBlogRequest;
use App\Http\Requests\Admin\Blog\UpdateBlogRequest;
use App\Http\Requests\Admin\Blog\UpdateBlogSequenceRequest;
use App\Http\Requests\Admin\Blog\UpdateBlogSettingsRequest;
use App\Models\BlogInfo;
use App\Models\ColumnSettings;
use App\Models\SelectType;
use App\Traits\UserLogTrait;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Intervention\Image\Laravel\Facades\Image;

class BlogService
{
    use UserLogTrait;

    /**
     * Directory (on the 'public' disk) where listing images are stored.
     */
    private const IMAGE_DIR = 'uploads/blog/images';

    /**
     * Directory (on the 'public' disk) where featured images are stored.
     */
    private const FEATURED_DIR = 'uploads/blog/featured';

    /**
     * Stored listing-image width.
     */
    private const IMAGE_WIDTH = 600;

    /**
     * Stored featured-image geometry.
     */
    private const FEATURED_WIDTH = 1200;

    private const FEATURED_HEIGHT = 600;

    /**
     * Data for the blog module admin view.
     *
     * @return array{
     *   blog_list: Collection<int, BlogInfo>,
     *   blog_categories: Collection<int, SelectType>,
     *   blog_settings: Collection<int, ColumnSettings>,
     * }
     */
    public function viewData(): array
    {
        return [
            'blog_list' => BlogInfo::with('category')->sorted()->get(),
            'blog_categories' => SelectType::where('use_for', SelectType::BLOG_CATEGORY)->active()->sorted()->get(),
            'blog_settings' => ColumnSettings::where('module', 'blog')->get(),
        ];
    }

    /**
     * Store a newly created blog post.
     *
     * @param  StoreBlogRequest  $request  Validated payload (+ optional images)
     * @return BlogInfo The created model
     */
    public function store(StoreBlogRequest $request): BlogInfo
    {
        $blog = new BlogInfo;
        $blog->blog_title = $request->blog_title;
        $blog->blog_excerpt = $request->blog_excerpt;
        $blog->blog_content = $request->blog_content;
        $blog->keywords = $request->keywords;
        $blog->blog_image = $this->storeImage($request, 'blog_image');
        $blog->blog_featured_image = $this->storeFeaturedImage($request);
        $blog->category_id = $request->category_id;
        $blog->blog_published = $request->blog_published;
        $blog->blog_status = $request->blog_status;
        $blog->save();

        $this->logUserActivity('Blog', 'Created a new blog post');

        return $blog;
    }

    /**
     * Find a single blog post by id (404-ModelNotFound-safe).
     *
     * Returns null when the record does not exist so the controller can
     * answer with an empty JSON payload instead of throwing.
     */
    public function find(string $blog_id): ?BlogInfo
    {
        return BlogInfo::where('id', $blog_id)->first();
    }

    /**
     * Find a single blog post plus the values the edit form reads back.
     *
     * `blog_published_input` is formatted in the application timezone so a
     * `datetime-local` input shows (and submits) the same wall-clock time
     * instead of the UTC representation of the stored value. The two `*_url`
     * keys are resolved only for a stored file, so the form shows a "current
     * image" card just for a record that actually has one.
     *
     * @return array<string, mixed>|null
     */
    public function findForEdit(string $blog_id): ?array
    {
        $blog = $this->find($blog_id);

        if ($blog === null) {
            return null;
        }

        return [
            'id' => $blog->getKey(),
            'blog_title' => $blog->blog_title,
            'blog_excerpt' => $blog->blog_excerpt,
            'blog_content' => $blog->blog_content,
            'keywords' => $blog->keywords,
            'category_id' => $blog->category_id,
            'blog_status' => $blog->blog_status ? 1 : 0,
            // The stored instant serialises in UTC (as it always did); the
            // input value is the wall-clock time the field has to show.
            'blog_published' => $blog->blog_published?->copy()->utc()->toIso8601String(),
            'blog_published_input' => $blog->blog_published?->format('Y-m-d\TH:i'),
            'blog_image_url' => $blog->blog_image ? $blog->blog_image_url : null,
            'blog_featured_image_url' => $blog->blog_featured_image
                ? $blog->blog_featured_image_url
                : null,
        ];
    }

    /**
     * Update an existing blog post.
     *
     * @param  UpdateBlogRequest  $request  Validated payload
     * @return BlogInfo The updated model
     *
     * @throws ModelNotFoundException
     */
    public function update(UpdateBlogRequest $request): BlogInfo
    {
        $blog = BlogInfo::findOrFail($request->blog_id);

        $blog->fill([
            'blog_title' => $request->blog_title,
            'blog_excerpt' => $request->blog_excerpt,
            'blog_content' => $request->blog_content,
            'keywords' => $request->keywords,
            'category_id' => $request->category_id,
            // An emptied datetime field clears the date; an omitted key keeps it.
            'blog_published' => $request->has('blog_published')
                ? $request->blog_published
                : $blog->blog_published,
            // Omitted status keeps the stored value instead of writing null.
            'blog_status' => $request->has('blog_status')
                ? $request->blog_status
                : $blog->blog_status,
        ]);

        $this->replaceImage($request, $blog, 'blog_image', fn () => $this->storeImage($request, 'blog_image'));
        $this->replaceImage($request, $blog, 'blog_featured_image', fn () => $this->storeFeaturedImage($request));

        $blog->save();

        $this->logUserActivity('Blog', 'Updated blog post');

        return $blog;
    }

    /**
     * Delete a blog post.
     *
     * @throws ModelNotFoundException
     */
    public function delete(string $blog_id): void
    {
        $blog = BlogInfo::findOrFail($blog_id);

        $this->deleteImage($blog->blog_image);
        $this->deleteImage($blog->blog_featured_image);

        $blog->delete();

        $this->logUserActivity('Blog', 'Removed blog post');
    }

    /**
     * Reorder (sequence-update) blog posts from a drag-sort payload.
     */
    public function updateSequence(UpdateBlogSequenceRequest $request): void
    {
        foreach ($request->input('order', []) as $item) {
            BlogInfo::where('id', $item['id'])
                ->update(['blog_sequence' => $item['sequence']]);
        }
    }

    /**
     * Toggle column visibility for the blog module.
     */
    public function updateSettings(UpdateBlogSettingsRequest $request): void
    {
        ColumnSettings::where('module', 'blog')
            ->get()
            ->each(function (ColumnSettings $setting) use ($request) {
                $setting->visibility = $request->has($setting->column_name) ? 1 : 0;
                $setting->save();
            });

        $this->logUserActivity('Blog', 'Updated Blog settings');
    }

    /*
    |--------------------------------------------------------------------------
    | Internals
    |--------------------------------------------------------------------------
    */

    /**
     * Apply a picked replacement, a queued removal, or neither to one image.
     *
     * A picked file wins over a removal request in the same payload. The new
     * file is stored before the old one is deleted, so a failed conversion
     * cannot leave the record without an image.
     */
    private function replaceImage(
        StoreBlogRequest|UpdateBlogRequest $request,
        BlogInfo $blog,
        string $field,
        callable $store
    ): void {
        $old = $blog->{$field};

        if ($request->hasFile($field)) {
            $blog->{$field} = $store();
            $this->deleteImage($old);

            return;
        }

        if ($request->boolean('remove_'.$field) && $old) {
            $this->deleteImage($old);
            $blog->{$field} = null;
        }
    }

    /**
     * Persist an uploaded listing image, rescaled and re-encoded as WebP.
     *
     * @return string|null Stored path, or null when nothing was uploaded.
     */
    private function storeImage(StoreBlogRequest|UpdateBlogRequest $request, string $field): ?string
    {
        if (! $request->hasFile($field)) {
            return null;
        }

        $path = self::IMAGE_DIR.'/'.Str::uuid().'.webp';

        $image = Image::read($request->file($field));
        $image->scale(width: self::IMAGE_WIDTH);

        Storage::disk('public')->put($path, $image->toWebp(80));

        return $path;
    }

    /**
     * Persist an uploaded featured image (cropped to 1200x600, WebP).
     *
     * @return string|null Stored path, or null when nothing was uploaded.
     */
    private function storeFeaturedImage(StoreBlogRequest|UpdateBlogRequest $request): ?string
    {
        if (! $request->hasFile('blog_featured_image')) {
            return null;
        }

        $path = self::FEATURED_DIR.'/'.Str::uuid().'.webp';

        $image = Image::read($request->file('blog_featured_image'));
        $image->cover(width: self::FEATURED_WIDTH, height: self::FEATURED_HEIGHT);

        Storage::disk('public')->put($path, $image->toWebp(80));

        return $path;
    }

    /**
     * Remove a stored image from disk (silently no-ops when absent).
     */
    private function deleteImage(?string $path): void
    {
        if ($path && Storage::disk('public')->exists($path)) {
            Storage::disk('public')->delete($path);
        }
    }
}
