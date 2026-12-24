<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PreferencesController extends Controller
{
    public function update(Request $request): JsonResponse
    {
        $v = $request->validate(['promo_opt_out' => ['required', 'boolean']]);
        $request->user()->forceFill(['promo_opt_out' => $v['promo_opt_out']])->save();

        return response()->json(['user' => $request->user()->fresh()->toApi()]);
    }
}
