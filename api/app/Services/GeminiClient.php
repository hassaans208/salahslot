<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/** Thin wrapper around the Gemini generateContent REST API. The key never leaves the server. */
class GeminiClient
{
    public function enabled(): bool
    {
        return (bool) config('salahslot.gemini.key');
    }

    /**
     * Ask Gemini for JSON that matches $schema.
     *
     * @return array<string, mixed>
     */
    public function json(string $system, string $prompt, array $schema): array
    {
        $model = config('salahslot.gemini.model');
        try {
            $res = Http::timeout(25)
                ->withHeaders(['x-goog-api-key' => config('salahslot.gemini.key')])
                ->post("https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent", [
                    'system_instruction' => ['parts' => [['text' => $system]]],
                    'contents' => [['role' => 'user', 'parts' => [['text' => $prompt]]]],
                    'generationConfig' => [
                        'temperature' => 0.4,
                        'maxOutputTokens' => 1200,
                        'response_mime_type' => 'application/json',
                        'response_schema' => $schema,
                    ],
                ]);
        } catch (ConnectionException) {
            throw new RuntimeException('AI service is not reachable right now.');
        }

        if ($res->failed()) {
            report(new RuntimeException('Gemini error '.$res->status().': '.mb_substr($res->body(), 0, 500)));
            throw new RuntimeException('AI service returned an error. Try again in a minute.');
        }

        $text = $res->json('candidates.0.content.parts.0.text');
        $data = is_string($text) ? json_decode($text, true) : null;
        if (! is_array($data)) {
            throw new RuntimeException('AI returned an unexpected answer. Try again.');
        }

        return $data;
    }
}
