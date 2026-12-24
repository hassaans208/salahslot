<!doctype html>
<html>
<body style="margin:0;background:#f6f3ec;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#17201f">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e4ded1;border-radius:14px;padding:24px">
        <tr><td>
          <p style="margin:0 0 4px;color:#c8963e;font-weight:700">SalahSlot Pro</p>
          @if ($kind === '3d')
            <h1 style="margin:0 0 14px;font-size:22px;color:#0f3d3e">Your free trial ends on {{ $ends }}</h1>
            <p style="margin:0 0 14px">Hi {{ $u->name }}, you have 3 days of Pro left. Keep it for $3 a month or $29 a year.</p>
          @elseif ($kind === 'last')
            <h1 style="margin:0 0 14px;font-size:22px;color:#0f3d3e">Last day of your Pro trial</h1>
            <p style="margin:0 0 14px">Hi {{ $u->name }}, your free Pro month ends today. Subscribe now and nothing changes.</p>
          @else
            <h1 style="margin:0 0 14px;font-size:22px;color:#0f3d3e">You're back on SalahSlot Free</h1>
            <p style="margin:0 0 14px">Hi {{ $u->name }}, your free Pro month has ended. Nothing was charged and nothing was deleted.</p>
          @endif
          <p style="margin:0 0 6px;font-size:13px;color:#5d6866">On the free plan:</p>
          <ul style="margin:0 0 18px;padding-left:18px;font-size:14px">
            <li>{{ $free['teams'] }} saved teams (Pro: 50). Teams above that stay saved, you just can't add more.</li>
            <li>{{ $free['members'] }} people per team (Pro: 50)</li>
            <li>{{ $free['ai_daily'] }} AI "My day" overviews a day (Pro: 30)</li>
            <li>Prayer-time blocking, Ramadan mode and the planner stay free</li>
          </ul>
          <p style="margin:0 0 20px">
            <a href="{{ $proUrl }}" style="display:inline-block;background:#0f3d3e;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px">{{ $kind === 'ended' ? 'Get Pro, $3/month' : 'Keep Pro, $3/month' }}</a>
          </p>
          <p style="margin:0;font-size:12px;color:#5d6866">You get this because you started a free Pro trial on SalahSlot. <a href="{{ $prefsUrl }}" style="color:#5d6866">Stop offers and trial emails</a>.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
