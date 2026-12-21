import 'package:flutter_test/flutter_test.dart';
import 'package:salahslot/engine/engine.dart';
import 'package:timezone/data/latest.dart' as tzdata;

void main() {
  setUpAll(tzdata.initializeTimeZones);
  final opts = Opts();

  test('zonedToUtc round-trips across DST', () {
    final t = zonedToUtc(2026, 3, 29, 10, 0, 'Europe/London');
    expect(zoned(t, 'Europe/London').hm, '10:00');
  });

  test('Lahore Dhuhr on 2026-12-21 matches the web app (12:02)', () {
    final m = Member.forCity('A', 'Lahore, Pakistan');
    final day = zoned(zonedToUtc(2026, 12, 21, 9, 0, 'Asia/Karachi'), 'Asia/Karachi');
    expect(zoned(prayerTimes(m, day)['dhuhr']!, 'Asia/Karachi').hm, '12:02');
  });

  test('best slots never land on a prayer', () {
    final members = [Member.forCity('A', 'Lahore, Pakistan'), Member.forCity('B', 'Riyadh, Saudi Arabia')];
    final slots = scoreDay(
        members: members, date: DateTime(2026, 12, 21), viewTz: 'Asia/Karachi', length: 30, step: 15, opts: opts);
    for (final s in bestSlots(slots, 10)) {
      for (final st in s.statuses) {
        expect(st.reason, isNot('prayer'));
      }
    }
  });

  test('Friday blocks Jumuah in Lahore', () {
    final t = zonedToUtc(2026, 12, 25, 12, 30, 'Asia/Karachi');
    expect(memberStatus(Member.forCity('A', 'Lahore, Pakistan'), t, 30, opts).prayer, 'jumuah');
  });

  test('Saudi weekend respected', () {
    final t = zonedToUtc(2026, 12, 25, 11, 0, 'Asia/Riyadh');
    expect(memberStatus(Member.forCity('B', 'Riyadh, Saudi Arabia'), t, 30, opts).reason, 'weekend');
  });

  test('non-praying member is never blocked by prayer', () {
    final m = Member.forCity('C', 'London, United Kingdom')..prays = false;
    final t = zonedToUtc(2026, 12, 21, 12, 5, 'Europe/London');
    expect(memberStatus(m, t, 30, opts).reason, isNot('prayer'));
  });

  test('API format round-trips HH:MM', () {
    final m = Member.forCity('A', 'Lahore, Pakistan')..start = 8 * 60 + 30;
    final api = m.toApi();
    expect(api['start'], '08:30');
    expect(Member.fromApi(api).start, 510);
  });
}
