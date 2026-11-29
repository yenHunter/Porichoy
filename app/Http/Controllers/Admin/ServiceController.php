<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\Service\StoreServiceRequest;
use App\Http\Requests\Admin\Service\UpdateServiceRequest;
use App\Http\Requests\Admin\Service\UpdateServiceSequenceRequest;
use App\Services\Service\ServiceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\View\View;

class ServiceController extends Controller
{
    public function __construct(
        private readonly ServiceService $service_service
    ) {}

    /**
     * Display the listing of the resource.
     */
    public function view(): View
    {
        return view('admin.pages.element.service', $this->service_service->viewData());
    }

    /**
     * Store a newly created service info in storage.
     *
     * @param  StoreServiceRequest  $request  Validated payload
     */
    public function store(StoreServiceRequest $request): JsonResponse|RedirectResponse
    {
        $this->service_service->store($request);

        if ($request->expectsJson()) {
            // The form is saved over JS and reloads the listing, so the message
            // rides along as a flash instead of a redirect.
            session()->flash('success', 'Service added successfully.');

            return response()->json(['message' => 'Service added successfully.']);
        }

        return back()->with('success', 'Service added successfully.');
    }

    /**
     * Get a service info by id.
     */
    public function edit(string $service_id): JsonResponse
    {
        return response()->json(
            $this->service_service->findForEdit($service_id)
        );
    }

    /**
     * Update an existing service info in storage.
     *
     * @param  UpdateServiceRequest  $request  Validated payload
     */
    public function update(UpdateServiceRequest $request): JsonResponse|RedirectResponse
    {
        $this->service_service->update($request);

        if ($request->expectsJson()) {
            session()->flash('success', 'Service info updated');

            return response()->json(['message' => 'Service info updated']);
        }

        return back()->with('success', 'Service info updated');
    }

    /**
     * Delete an existing service info from storage.
     */
    public function delete(string $service_id): RedirectResponse
    {
        $this->service_service->delete($service_id);

        return back()->with('success', 'Service info deleted');
    }

    /**
     * Update the sequence of multiple service info records.
     */
    public function update_sequence(UpdateServiceSequenceRequest $request): JsonResponse
    {
        $this->service_service->updateSequence($request);

        return response()->json(['status' => 'success']);
    }
}
