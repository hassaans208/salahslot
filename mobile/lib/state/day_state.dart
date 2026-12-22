import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/cities.dart';
import '../engine/engine.dart';
import 'app_state.dart';

/// "My day": Google Calendar + SalahSlot meetings and the Gemini overview, all through our API.
class DayState extends ChangeNotifier {
  final AppState app;
  DayState(this.app);

  Map<String, dynamic>? day;
  Map<String, dynamic>? overview;
  bool cached = false;
  bool loading = false;
  String? error;

  String get tz => (app.user?.location?['tz'] as String?) ?? app.viewTz;
  String get dateStr {
    final d = app.date;
    return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  City nearestCity(double lat, double lng) {
    double rad(double d) => d * math.pi / 180;
    var best = cities.first;
    var bestD = double.infinity;
    for (final c in cities) {
      final a = math.pow(math.sin(rad(c.lat - lat) / 2), 2) +
          math.cos(rad(lat)) * math.cos(rad(c.lat)) * math.pow(math.sin(rad(c.lng - lng) / 2), 2);
      final d = 2 * 6371 * math.asin(math.sqrt(a));
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  /// The user's prayer times (HH:MM in [tz]) for the selected date.
  Map<String, String> myPrayers() {
    final loc = app.user?.location;
    final city = loc != null
        ? nearestCity((loc['lat'] as num).toDouble(), (loc['lng'] as num).toDouble())
        : findCity(app.members.first.city);
    final me = Member(name: 'me', city: city.id, method: city.method, madhab: city.madhab, weekend: {});
    final noon = zoned(zonedToUtc(app.date.year, app.date.month, app.date.day, 12, 0, city.tz), city.tz);
    final t = prayerTimes(me, noon);
    return {for (final e in t.entries) e.key: zoned(e.value, tz).hm};
  }

  Future<T?> _run<T>(Future<T> Function() f) async {
    loading = true;
    error = null;
    notifyListeners();
    try {
      return await f();
    } catch (e) {
      error = e.toString();
      return null;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  Future<void> load() => _run(() async {
        await app.api.me();
        day = await app.api.day(dateStr, tz);
      });

  Future<void> runOverview() => _run(() async {
        final r = await app.api.overview(dateStr, tz, myPrayers());
        overview = Map<String, dynamic>.from(r['overview'] as Map);
        cached = r['cached'] == true;
        day = r;
      });

  /// Returns the nearest city name, or null if permission was refused.
  Future<String?> useLocation() => _run(() async {
        if (!await Geolocator.isLocationServiceEnabled()) throw Exception('Turn on location services first.');
        var perm = await Geolocator.checkPermission();
        if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
        if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
          throw Exception('Location permission was denied.');
        }
        final pos = await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(accuracy: LocationAccuracy.low, timeLimit: Duration(seconds: 15)),
        );
        final city = nearestCity(pos.latitude, pos.longitude);
        await app.api.setLocation(pos.latitude, pos.longitude, city.tz, 'Near ${city.name}');
        return city.name;
      });

  Future<void> clearLocation() => _run(() => app.api.clearLocation());

  Future<void> connectGoogle() => _run(() async {
        final url = await app.api.googleConnectUrl();
        if (!await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication)) {
          throw Exception('Could not open the browser.');
        }
      });

  Future<void> disconnectGoogle() => _run(() => app.api.googleDisconnect());

  Future<void> setPrayerBlock(bool on) => _run(() => app.api.setPrayerBlock(on));
  Future<int?> syncGoogle() => _run(() => app.api.googleSync());
}
