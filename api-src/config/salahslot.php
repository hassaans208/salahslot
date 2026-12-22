<?php

// SalahSlot integrations. All values come from .env.
return [
    'frontend_url' => env('FRONTEND_URL', 'https://salahslot.avinertech.cloud'),

    'gemini' => [
        'key' => env('GEMINI_API_KEY'),
        'model' => env('GEMINI_MODEL', 'gemini-3.5-flash-lite'),
        'fallbacks' => env('GEMINI_FALLBACK_MODELS', 'gemini-3.1-flash-lite,gemini-3.6-flash,gemini-3.5-flash'),
        // Google user data (Calendar events) is NOT sent to Gemini by default: Google's Limited Use policy
        // forbids it being used to improve AI models, which the free Gemini tier may do.
        // Only turn on with a paid Gemini tier AND an updated privacy policy.
        'include_google_events' => (bool) env('GEMINI_INCLUDE_GOOGLE_EVENTS', false),
    ],

    // Clerk (Google / GitHub / Microsoft sign-in). Clerk logins are exchanged for normal Sanctum tokens.
    'clerk' => [
        'publishable_key' => env('CLERK_PUBLISHABLE_KEY'),
        'secret_key' => env('CLERK_SECRET_KEY'),
        // Optional: defaults to <Frontend API>/.well-known/jwks.json derived from the publishable key
        'jwks_url' => env('CLERK_JWKS_URL'),
        // Origins allowed in the token's azp claim
        'authorized_parties' => array_filter(array_map('trim', explode(',', env('CLERK_AUTHORIZED_PARTIES', 'https://salahslot.avinertech.cloud,http://localhost:5173')))),
    ],

    // Where a signed-in web session may hand a one-time code to (mobile app deep link, Claude connector)
    'handoff_redirects' => array_filter(array_map('trim', explode(',', env('HANDOFF_REDIRECTS', 'salahslot://auth,https://mcp-salahslot.avinertech.cloud/oauth/clerk')))),

    // SalahSlot Pro via Kelviq (merchant of record). Prayer blocking and Ramadan mode stay free.
    'billing' => [
        'kelviq' => [
            'server_key' => env('KELVIQ_SERVER_KEY'),
            'webhook_secret' => env('KELVIQ_WEBHOOK_SECRET'),
            'plan' => env('KELVIQ_PLAN', 'salahslot-pro'),
            'sandbox' => (bool) env('KELVIQ_SANDBOX', true),
        ],
        'trial_days' => (int) env('PRO_TRIAL_DAYS', 30), // in-app trial, no card, once per account
        'limits' => [
            'free' => ['teams' => (int) env('FREE_TEAMS', 3), 'members' => (int) env('FREE_MEMBERS', 8), 'ai_daily' => (int) env('FREE_AI_DAILY', 3)],
            'pro' => ['teams' => (int) env('PRO_TEAMS', 50), 'members' => (int) env('PRO_MEMBERS', 50), 'ai_daily' => (int) env('PRO_AI_DAILY', 30)],
        ],
    ],

    // Auto prayer blocker: prayer times come from the shared adhan engine in mcp/.
    'prayer' => [
        'node' => env('NODE_BIN', 'node'),
        'script' => env('PRAYER_SCRIPT', base_path('../mcp/bin/prayer-times.mjs')),
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI', 'https://api-salahslot.avinertech.cloud/api/v1/google/callback'),
        // Least privilege: create/delete events + read event times. No contacts, no Gmail.
        'scopes' => ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'],
    ],
];
