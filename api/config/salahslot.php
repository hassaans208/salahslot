<?php

// SalahSlot integrations. All values come from .env.
return [
    'frontend_url' => env('FRONTEND_URL', 'https://salahslot.avinertech.cloud'),

    'gemini' => [
        'key' => env('GEMINI_API_KEY'),
        'model' => env('GEMINI_MODEL', 'gemini-3.5-flash-lite'),
        'daily_limit' => (int) env('GEMINI_DAILY_LIMIT', 30), // overviews per user per day
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI', 'https://api-salahslot.avinertech.cloud/api/v1/google/callback'),
        // Least privilege: create/delete events + read event times. No contacts, no Gmail.
        'scopes' => ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'],
    ],
];
