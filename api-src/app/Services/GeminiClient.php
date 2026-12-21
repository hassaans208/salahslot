<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/** Gemini generateContent wrapper with retry + model fallback on overload (429/500/503). */
class GeminiClient
{
    public function enabled(): bool
    {
        return (bool) config('salahslot.gemini.key');
    }

    public function json(string $system, string $prompt, array $schema): array
    {
        $models = array_values(array_unique(array_filter(array_merge(
            [config('salahslot.gemini.model')],
            array_map('trim', explode(',', (string) config('salahslot.gemini.fallbacks')))
        ))));
        $body = [
            'system_instruction' => ['parts' => [['text' => $system]]],
            'contents' => [['role' => 'user', 'parts' => [['text' => $prompt]]]],
            'generationConfig' => [
                'temperature' => 0.4,
                'maxOutputTokens' => 1200,
                'response_mime_type' => 'application/json',
                'response_schema' => $schema,
            ],
        ];

        foreach ($models as $model) {
            foreach ([0, 800, 2000] as $waitMs) {           // up to 3 tries per model
                if ($waitMs) {
                    usleep($waitMs * 1000);
                }
                try {
                    $res = Http::timeout(25)
                        ->withHeaders(['x-goog-api-key' => config('salahslot.gemini.key')])
                        ->post("https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent", $body);
                } catch (ConnectionException) {
                    continue;
                }
                if ($res->successful()) {
                    $data = json_decode((string) $res->json('candidates.0.content.parts.0.text'), true);
                    if (is_array($data)) {
                        return $data;
                    }
                    break;                                   // bad output: try next model
                }
                if (in_array($res->status(), [429, 500, 503], true)) {
                    continue;                                // busy: retry
                }
                if ($res->status() === 404) {
                    break;                                   // model not available: next model
                }
                report(new RuntimeException("Gemini error {$res->status()} ({$model}): ".mb_substr($res->body(), 0, 300)));
                throw new RuntimeException('AI service returned an error. Try again in a minute.');
            }
        }
        report(new RuntimeException('Gemini busy on all models: '.implode(', ', $models)));
        throw new RuntimeException('The AI service is busy right now. Please try again in a minute.');
    }
}
