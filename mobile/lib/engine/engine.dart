// Pure scheduling logic (no Flutter imports). Mirrors src/engine.js in the web app.
import 'package:adhan/adhan.dart';
import 'package:timezone/timezone.dart' as tz;

import '../data/cities.dart';

const kDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const kPrayers = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const kPrayerLabel = {
  'fajr': 'Fajr', 'dhuhr': 'Dhuhr', 'asr': 'Asr', 'maghrib': 'Maghrib', 'isha': 'Isha', 'jumuah': "Jumu'ah",
};
const _min = 60000;

class Member {
  String name;
  String? email;
  String city;
  bool prays;
  String method;
  String madhab; // 'Hanafi' | 'Shafi'
  int start; // minutes from midnight, local
  int end;
  Set<String> weekend; // e.g. {'Fri','Sat'}

  Member({
    required this.name,
    this.email,
    required this.city,
    this.prays = true,
    required this.method,
    required this.madhab,
    this.start = 9 * 60,
    this.end = 18 * 60,
    required this.weekend,
  });

  factory Member.forCity(String name, String cityId) {
    final c = findCity(cityId);
    const gulf = {'Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman', 'Iraq', 'Jordan', 'Egypt', 'Algeria'};
    return Member(
      name: name,
      city: c.id,
      method: c.method,
      madhab: c.madhab,
      weekend: c.country == 'Iran' ? {'Fri'} : gulf.contains(c.country) ? {'Fri', 'Sat'} : {'Sat', 'Sun'},
    );
  }

  Map<String, dynamic> toJson() => {
        'name': name, 'email': (email == null || email!.isEmpty) ? null : email, 'city': city, 'prays': prays, 'method': method, 'madhab': madhab,
        'start': start, 'end': end, 'weekend': weekend.toList(),
      };

  /// API / web format: start and end as "HH:MM".
  Map<String, dynamic> toApi() => {...toJson(), 'start': _hhmm(start), 'end': _hhmm(end)};

  factory Member.fromApi(Map<String, dynamic> j) =>
      Member.fromJson({...j, 'start': _mins(j['start'] as String), 'end': _mins(j['end'] as String)});

  factory Member.fromJson(Map<String, dynamic> j) => Member(
        name: j['name'] as String,
        email: j['email'] as String?,
        city: j['city'] as String,
        prays: j['prays'] as bool? ?? true,
        method: j['method'] as String,
        madhab: j['madhab'] as String,
        start: j['start'] as int? ?? 540,
        end: j['end'] as int? ?? 1080,
        weekend: Set<String>.from(j['weekend'] as List? ?? const ['Sat', 'Sun']),
      );
}

class Opts {
  int before;
  int after;
  bool jumuah;
  bool ramadan;
  bool weekendOff;
  Opts({this.before = 0, this.after = 20, this.jumuah = true, this.ramadan = false, this.weekendOff = true});

  Map<String, dynamic> toJson() =>
      {'before': before, 'after': after, 'jumuah': jumuah, 'ramadan': ramadan, 'weekendOff': weekendOff};
  factory Opts.fromJson(Map<String, dynamic> j) => Opts(
        before: j['before'] as int? ?? 0,
        after: j['after'] as int? ?? 20,
        jumuah: j['jumuah'] as bool? ?? true,
        ramadan: j['ramadan'] as bool? ?? false,
        weekendOff: j['weekendOff'] as bool? ?? true,
      );
}

/// Wall-clock parts of an instant in a time zone.
class Local {
  final int y, m, d, h, min, weekday; // weekday: 1 = Mon
  const Local(this.y, this.m, this.d, this.h, this.min, this.weekday);
  String get wd => kDays[weekday - 1];
  String get date => '$y-${_p(m)}-${_p(d)}';
  String get hm => '${_p(h)}:${_p(min)}';
}

String _p(int n) => n.toString().padLeft(2, '0');
String _hhmm(int m) => '${_p(m ~/ 60)}:${_p(m % 60)}';
int _mins(String s) {
  final parts = s.split(':');
  return int.parse(parts[0]) * 60 + int.parse(parts[1]);
}

Local zoned(int ms, String tzName) {
  final t = tz.TZDateTime.fromMillisecondsSinceEpoch(tz.getLocation(tzName), ms);
  return Local(t.year, t.month, t.day, t.hour, t.minute, t.weekday);
}

int zonedToUtc(int y, int m, int d, int h, int min, String tzName) =>
    tz.TZDateTime(tz.getLocation(tzName), y, m, d, h, min).millisecondsSinceEpoch;

// ---- prayer times -------------------------------------------------------
// If your adhan version names the enum values differently, this switch is the
// only place to adjust (check with: flutter analyze).
CalculationParameters _params(String method) {
  switch (method) {
    case 'Egyptian':
      return CalculationMethod.egyptian.getParameters();
    case 'Karachi':
      return CalculationMethod.karachi.getParameters();
    case 'UmmAlQura':
      return CalculationMethod.umm_al_qura.getParameters();
    case 'Dubai':
      return CalculationMethod.dubai.getParameters();
    case 'Qatar':
      return CalculationMethod.qatar.getParameters();
    case 'Kuwait':
      return CalculationMethod.kuwait.getParameters();
    case 'MoonsightingCommittee':
      return CalculationMethod.moon_sighting_committee.getParameters();
    case 'Singapore':
      return CalculationMethod.singapore.getParameters();
    case 'Turkey':
      return CalculationMethod.turkey.getParameters();
    case 'Tehran':
      return CalculationMethod.tehran.getParameters();
    case 'NorthAmerica':
      return CalculationMethod.north_america.getParameters();
    default:
      return CalculationMethod.muslim_world_league.getParameters();
  }
}

int _ms(DateTime? d) => d!.millisecondsSinceEpoch;

final _prayerCache = <String, Map<String, int>>{};

/// Prayer instants (epoch ms) for a member on their local calendar date.
Map<String, int> prayerTimes(Member m, Local day) {
  final key = '${m.city}|${m.method}|${m.madhab}|${day.date}';
  final hit = _prayerCache[key];
  if (hit != null) return hit;
  final c = findCity(m.city);
  final params = _params(m.method)..madhab = m.madhab == 'Hanafi' ? Madhab.hanafi : Madhab.shafi;
  final pt = PrayerTimes(Coordinates(c.lat, c.lng), DateComponents(day.y, day.m, day.d), params);
  final out = {
    'fajr': _ms(pt.fajr), 'dhuhr': _ms(pt.dhuhr), 'asr': _ms(pt.asr),
    'maghrib': _ms(pt.maghrib), 'isha': _ms(pt.isha),
  };
  _prayerCache[key] = out;
  return out;
}

class Window {
  final int start, end;
  final String label;
  const Window(this.start, this.end, this.label);
}

List<Window> blockedWindows(Member m, Local day, Opts o) {
  if (!m.prays) return const [];
  final t = prayerTimes(m, day);
  final isFriday = zoned(t['dhuhr']!, findCity(m.city).tz).wd == 'Fri';
  final out = <Window>[];
  for (final p in kPrayers) {
    var before = o.before, after = o.after, label = p;
    if (p == 'dhuhr' && isFriday && o.jumuah) {
      before = 15;
      after = 60;
      label = 'jumuah';
    }
    if (p == 'maghrib' && o.ramadan) {
      before = 30;
      after = 60;
    }
    out.add(Window(t[p]! - before * _min, t[p]! + after * _min, label));
  }
  return out;
}

class Status {
  final bool ok;
  final String? reason; // 'off-hours' | 'weekend' | 'prayer'
  final String? prayer;
  final Local local;
  const Status(this.ok, this.local, {this.reason, this.prayer});

  String get text {
    if (ok) return '✓';
    if (reason == 'prayer') return kPrayerLabel[prayer] ?? 'Prayer';
    return reason == 'weekend' ? 'Weekend' : 'Off hours';
  }
}

Status memberStatus(Member m, int t, int lenMin, Opts o) {
  final c = findCity(m.city);
  final z = zoned(t, c.tz);
  final end = t + lenMin * _min;
  final offDay = o.weekendOff && m.weekend.contains(z.wd);
  final ws = zonedToUtc(z.y, z.m, z.d, m.start ~/ 60, m.start % 60, c.tz);
  final we = zonedToUtc(z.y, z.m, z.d, m.end ~/ 60, m.end % 60, c.tz);
  if (offDay || t < ws || end > we) return Status(false, z, reason: offDay ? 'weekend' : 'off-hours');
  for (final w in blockedWindows(m, z, o)) {
    if (t < w.end && end > w.start) return Status(false, z, reason: 'prayer', prayer: w.label);
  }
  return Status(true, z);
}

class Slot {
  final int t;
  final Local label;
  final List<Status> statuses;
  int get free => statuses.where((s) => s.ok).length;
  bool get anyWorking => statuses.any((s) => s.ok || s.reason == 'prayer');
  const Slot(this.t, this.label, this.statuses);
}

List<Slot> scoreDay({
  required List<Member> members,
  required DateTime date,
  required String viewTz,
  required int length,
  int step = 30,
  required Opts opts,
}) {
  final slots = <Slot>[];
  for (var mins = 0; mins < 24 * 60; mins += step) {
    final t = zonedToUtc(date.year, date.month, date.day, mins ~/ 60, mins % 60, viewTz);
    slots.add(Slot(t, zoned(t, viewTz), [for (final m in members) memberStatus(m, t, length, opts)]));
  }
  return slots;
}

List<Slot> bestSlots(List<Slot> slots, [int n = 6]) {
  final list = slots.where((s) => s.free > 0).toList()
    ..sort((a, b) => b.free != a.free ? b.free - a.free : a.t - b.t);
  return list.take(n).toList();
}

/// RFC 5545 calendar invite (same format as the website's .ics download).
String buildIcs({required int startMs, required int lengthMin, required String title, required List<String> people, String? link}) {
  String f(int ms) => DateTime.fromMillisecondsSinceEpoch(ms, isUtc: true)
      .toIso8601String()
      .replaceAll(RegExp(r'[-:]'), '')
      .replaceAll(RegExp(r'\.\d+'), '');
  String esc(String s) => s.replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replaceAll('\n', '\\n');
  final desc = ['Planned around prayer times with SalahSlot', if (link != null && link.isNotEmpty) 'Join: $link', ...people].join('\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SalahSlot//EN', 'BEGIN:VEVENT',
    'UID:$startMs-${DateTime.now().microsecondsSinceEpoch}@salahslot',
    'DTSTAMP:${f(DateTime.now().millisecondsSinceEpoch)}',
    'DTSTART:${f(startMs)}',
    'DTEND:${f(startMs + lengthMin * _min)}',
    'SUMMARY:${esc(title)}',
    'DESCRIPTION:${esc(desc)}',
    if (link != null && link.isNotEmpty) 'URL:$link',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
}
