<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class TeamRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // ownership is checked in the controller
    }

    public function rules(): array
    {
        $days = 'in:Mon,Tue,Wed,Thu,Fri,Sat,Sun';
        $methods = 'in:MuslimWorldLeague,Egyptian,Karachi,UmmAlQura,Dubai,Qatar,Kuwait,MoonsightingCommittee,Singapore,Turkey,Tehran,NorthAmerica';

        return [
            'name' => ['required', 'string', 'max:80'],
            'data' => ['required', 'array'],
            'data.length' => ['required', 'integer', 'in:15,30,45,60,90'],
            'data.opts' => ['required', 'array'],
            'data.opts.before' => ['required', 'integer', 'between:0,60'],
            'data.opts.after' => ['required', 'integer', 'between:0,90'],
            'data.opts.jumuah' => ['required', 'boolean'],
            'data.opts.ramadan' => ['required', 'boolean'],
            'data.opts.weekendOff' => ['required', 'boolean'],
            'data.members' => ['required', 'array', 'min:1', 'max:100'], // plan limit checked in the controller
            'data.members.*.name' => ['required', 'string', 'max:40'],
            'data.members.*.email' => ['nullable', 'email', 'max:190'],
            'data.members.*.city' => ['required', 'string', 'max:80'],
            'data.members.*.prays' => ['required', 'boolean'],
            'data.members.*.method' => ['required', 'string', $methods],
            'data.members.*.madhab' => ['required', 'in:Hanafi,Shafi'],
            'data.members.*.start' => ['required', 'regex:/^([01]\d|2[0-3]):[0-5]\d$/'],
            'data.members.*.end' => ['required', 'regex:/^([01]\d|2[0-3]):[0-5]\d$/'],
            'data.members.*.weekend' => ['present', 'array', 'max:7'],
            'data.members.*.weekend.*' => ['string', $days],
        ];
    }

    /** Only whitelisted keys reach the database. */
    public function validatedTeam(): array
    {
        $v = $this->validated();
        $members = array_map(fn ($m) => [
            'name' => $m['name'], 'email' => $m['email'] ?? null, 'city' => $m['city'], 'prays' => (bool) $m['prays'],
            'method' => $m['method'], 'madhab' => $m['madhab'],
            'start' => $m['start'], 'end' => $m['end'], 'weekend' => array_values($m['weekend']),
        ], $v['data']['members']);

        return [
            'name' => $v['name'],
            'data' => [
                'length' => (int) $v['data']['length'],
                'opts' => array_map(fn ($x) => is_bool($x) ? $x : (int) $x, $v['data']['opts']),
                'members' => $members,
            ],
        ];
    }
}
