<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BillingController;
use App\Http\Controllers\Api\PrayerBlockController;
use App\Http\Controllers\Api\PreferencesController;
use App\Http\Controllers\Api\ClerkAuthController;
use App\Http\Controllers\Api\DayController;
use App\Http\Controllers\Api\GoogleController;
use App\Http\Controllers\Api\LocationController;
use App\Http\Controllers\Api\MeetingController;
use App\Http\Controllers\Api\TeamController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('health', fn () => ['ok' => true]);

    Route::middleware('throttle:10,1')->group(function () {
        Route::post('auth/register', [AuthController::class, 'register']);
        Route::post('auth/login', [AuthController::class, 'login']);
        Route::post('auth/clerk', [ClerkAuthController::class, 'login']);
        Route::post('auth/handoff/exchange', [ClerkAuthController::class, 'handoffExchange']);
    });

    Route::get('shared/{token}', [TeamController::class, 'shared'])->middleware('throttle:60,1');
    Route::post('billing/webhook', [BillingController::class, 'webhook'])->middleware('throttle:120,1');
    Route::get('google/callback', [GoogleController::class, 'callback'])->middleware('throttle:20,1');

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('me', [AuthController::class, 'me']);
        Route::post('auth/handoff/code', [ClerkAuthController::class, 'handoffCode'])->middleware('throttle:10,1');
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::delete('me', [AuthController::class, 'destroy']);

        Route::apiResource('teams', TeamController::class);
        Route::post('teams/{team}/share', [TeamController::class, 'share']);
        Route::delete('teams/{team}/share', [TeamController::class, 'unshare']);

        Route::apiResource('meetings', MeetingController::class)->only(['index', 'store', 'show', 'destroy']);
        Route::post('meetings/{meeting}/send', [MeetingController::class, 'send'])->middleware('throttle:10,1');

        Route::post('billing/checkout', [BillingController::class, 'checkout'])->middleware('throttle:10,1');
        Route::post('billing/trial', [BillingController::class, 'trial'])->middleware('throttle:5,1');
        Route::post('billing/portal', [BillingController::class, 'portal'])->middleware('throttle:10,1');

        Route::put('me/preferences', [PreferencesController::class, 'update'])->middleware('throttle:20,1');
        Route::put('me/prayer-block', [PrayerBlockController::class, 'update'])->middleware('throttle:20,1');
        Route::put('me/location', [LocationController::class, 'update']);
        Route::delete('me/location', [LocationController::class, 'destroy']);

        Route::post('google/connect', [GoogleController::class, 'connect']);
        Route::delete('google', [GoogleController::class, 'disconnect']);
        Route::post('google/sync', [GoogleController::class, 'sync'])->middleware('throttle:5,1');

        Route::get('day', [DayController::class, 'show'])->middleware('throttle:30,1');
        Route::post('ai/overview', [DayController::class, 'overview'])->middleware('throttle:10,1');
    });
});
