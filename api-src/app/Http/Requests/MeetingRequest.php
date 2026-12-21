<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class MeetingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'max:120'],
            'starts_at' => ['required', 'date', 'after:-1 day'],
            'length' => ['required', 'integer', 'in:15,30,45,60,90'],
            'link' => ['nullable', 'url:https', 'max:500'],
            'team_id' => ['nullable', 'integer'],
            'view_tz' => ['required', 'timezone:all'],
            'attendees' => ['required', 'array', 'min:1', 'max:20'],
            'attendees.*.name' => ['required', 'string', 'max:40'],
            'attendees.*.email' => ['nullable', 'email', 'max:190'],
            'attendees.*.city' => ['required', 'string', 'max:80'],
            'attendees.*.tz' => ['required', 'timezone:all'],
            'send' => ['sometimes', 'boolean'],
        ];
    }
}
