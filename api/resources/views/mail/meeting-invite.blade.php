<!doctype html>
<html>
<body style="margin:0;background:#f6f3ec;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#17201f">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e4ded1;border-radius:14px;padding:24px">
        <tr><td>
          <p style="margin:0 0 4px;color:#c8963e;font-weight:700">SalahSlot</p>
          <h1 style="margin:0 0 16px;font-size:22px;color:#0f3d3e">{{ $m->title }}</h1>
          <p style="margin:0 0 6px">Hi {{ $attendee['name'] }},</p>
          <p style="margin:0 0 16px">{{ $organizer->name }} invited you to a {{ $m->length }} minute meeting.</p>
          <p style="margin:0 0 4px;font-size:13px;color:#5d6866">Your local time ({{ $attendee['city'] }})</p>
          <p style="margin:0 0 20px;font-size:20px;font-weight:700">{{ $local }}</p>
          @if ($m->link)
            <p style="margin:0 0 20px">
              <a href="{{ $m->link }}" style="display:inline-block;background:#0f3d3e;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px">Join {{ $provider }}</a>
            </p>
            <p style="margin:0 0 20px;font-size:12px;color:#5d6866;word-break:break-all">{{ $m->link }}</p>
          @endif
          <p style="margin:0 0 4px;font-size:13px;color:#5d6866">Everyone's time</p>
          <ul style="margin:0 0 20px;padding-left:18px;font-size:14px">
            @foreach ($m->attendees as $a)
              <li>{{ $a['name'] }}: {{ $m->starts_at->copy()->setTimezone($a['tz'])->format('D H:i') }} ({{ $a['city'] }})</li>
            @endforeach
          </ul>
          <p style="margin:0;font-size:12px;color:#5d6866">The attached invite.ics adds this to your calendar. The time was chosen to avoid prayer times. Reply to this email to reach {{ $organizer->name }}.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
