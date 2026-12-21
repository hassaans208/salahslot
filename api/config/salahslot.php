<?php

// SalahSlot integrations. All values come from .env.
return [
    'frontend_url' => env('FRONTEND_URL', 'https://salahslot.avinertech.cloud'),

    'gemini' => [
        'key' => env('GEMINI_API_KEY'),
        'model' => env('GEMINI_MODEL', 'gemini-3.5-flash-lite'),
        'fallbacks' => env('GEMINI_FALLBACK_MODELS', 'gemini-3.1-flash-lite,gemini-3.6-flash,gemini-3.5-flash'),
        'daily_limit' => (int) env('GEMINI_DAILY_LIMIT', 30), // overviews per user per day
        // Google user data (Calendar events) is NOT sent to Gemini by default: Google's Limited Use policy
        // forbids it being used to improve AI models, which the free Gemini tier may do.
        // Only turn on with a paid Gemini tier AND an updated privacy policy.
        'include_google_events' => (bool) env('GEMINI_INCLUDE_GOOGLE_EVENTS', false),
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI', 'https://api-salahslot.avinertech.cloud/api/v1/google/callback'),
        // Least privilege: create/delete events + read event times. No contacts, no Gmail.
        'scopes' => ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'],
    ],
];
