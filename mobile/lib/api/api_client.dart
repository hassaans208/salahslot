import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

/// Override at build time: flutter run --dart-define=API_BASE=http://10.0.2.2:8000/api/v1
const kApiBase = String.fromEnvironment('API_BASE', defaultValue: 'https://api-salahslot.avinertech.cloud/api/v1');

class ApiException implements Exception {
  final int status;
  final String message;
  ApiException(this.status, this.message);
  @override
  String toString() => message;
}

class ApiUser {
  final int id;
  final String name, email;
  final Map<String, dynamic>? location; // {lat, lng, tz, label}
  final String? googleEmail;
  final String plan; // free | pro
  final bool trial, trialAvailable;
  final DateTime? planEndsAt;
  final Map<String, dynamic>? prayerBlock; // {enabled, method, madhab, minutes, prayers, synced_at, error}
  ApiUser(this.id, this.name, this.email,
      {this.location,
      this.googleEmail,
      this.plan = 'free',
      this.trial = false,
      this.trialAvailable = false,
      this.planEndsAt,
      this.prayerBlock});
  bool get prayerBlockOn => prayerBlock?['enabled'] == true;
  bool get isPro => plan == 'pro';
  factory ApiUser.fromJson(Map<String, dynamic> j) => ApiUser(
        j['id'] as int,
        j['name'] as String,
        j['email'] as String,
        location: j['location'] == null ? null : Map<String, dynamic>.from(j['location'] as Map),
        googleEmail: j['google'] == null ? null : (j['google'] as Map)['email'] as String?,
        plan: (j['plan'] is Map ? (j['plan'] as Map)['name'] as String? : null) ?? 'free',
        trial: j['plan'] is Map && (j['plan'] as Map)['trial'] == true,
        trialAvailable: j['plan'] is Map && (j['plan'] as Map)['trial_available'] == true,
        planEndsAt: j['plan'] is Map && (j['plan'] as Map)['ends_at'] != null
            ? DateTime.tryParse((j['plan'] as Map)['ends_at'] as String)
            : null,
        prayerBlock: j['prayer_block'] is Map ? Map<String, dynamic>.from(j['prayer_block'] as Map) : null,
      );
  Map<String, dynamic> toJson() => {
        'id': id, 'name': name, 'email': email, 'location': location,
        'google': googleEmail == null ? null : {'email': googleEmail},
        'plan': {'name': plan, 'trial': trial, 'trial_available': trialAvailable, 'ends_at': planEndsAt?.toIso8601String()},
        'prayer_block': prayerBlock,
      };
}

class RemoteTeam {
  final int id;
  final String name;
  final Map<String, dynamic> data;
  final int updatedAt; // epoch ms
  RemoteTeam(this.id, this.name, this.data, this.updatedAt);
  factory RemoteTeam.fromJson(Map<String, dynamic> j) => RemoteTeam(
        j['id'] as int,
        j['name'] as String,
        Map<String, dynamic>.from(j['data'] as Map),
        DateTime.tryParse(j['updated_at'] as String? ?? '')?.millisecondsSinceEpoch ?? 0,
      );
}

class RemoteMeeting {
  final int id;
  final String title;
  final DateTime startsAt; // UTC
  final int length;
  final String? link, provider;
  final int attendeeCount;
  final bool invitesSent;
  RemoteMeeting(this.id, this.title, this.startsAt, this.length, this.link, this.provider, this.attendeeCount,
      this.invitesSent);
  factory RemoteMeeting.fromJson(Map<String, dynamic> j) => RemoteMeeting(
        j['id'] as int,
        j['title'] as String,
        DateTime.parse(j['starts_at'] as String),
        j['length'] as int,
        j['link'] as String?,
        j['provider'] as String?,
        (j['attendees'] as List).length,
        j['invites_sent_at'] != null,
      );
}

class ApiClient {
  static const _storage = FlutterSecureStorage();
  static const _tokenKey = 'salahslot_token';
  static const _userKey = 'salahslot_user';

  String? token;
  ApiUser? user;

  Future<void> restore() async {
    token = await _storage.read(key: _tokenKey);
    final u = await _storage.read(key: _userKey);
    if (u != null) user = ApiUser.fromJson(jsonDecode(u) as Map<String, dynamic>);
  }

  Future<void> _saveSession(Map<String, dynamic> r) async {
    token = r['token'] as String;
    user = ApiUser.fromJson(Map<String, dynamic>.from(r['user'] as Map));
    await _storage.write(key: _tokenKey, value: token);
    await _storage.write(key: _userKey, value: jsonEncode(user!.toJson()));
  }

  Future<ApiUser> _saveUser(Map<String, dynamic> r) async {
    user = ApiUser.fromJson(Map<String, dynamic>.from(r['user'] as Map));
    await _storage.write(key: _userKey, value: jsonEncode(user!.toJson()));
    return user!;
  }

  Future<ApiUser> me() async => _saveUser(await _req('GET', '/me'));
  Future<ApiUser> setLocation(double lat, double lng, String tz, String label) async =>
      _saveUser(await _req('PUT', '/me/location', {'lat': lat, 'lng': lng, 'tz': tz, 'label': label}));
  Future<ApiUser> clearLocation() async => _saveUser(await _req('DELETE', '/me/location'));
  /// SalahSlot Pro: hosted Kelviq checkout ('monthly' | 'yearly') and the billing portal.
  Future<String> checkoutUrl(String period) async =>
      (await _req('POST', '/billing/checkout', {'period': period, 'return': '/'}))['url'] as String;
  Future<ApiUser> startTrial() async => _saveUser(await _req('POST', '/billing/trial'));
  Future<String> billingPortalUrl() async => (await _req('POST', '/billing/portal'))['url'] as String;
  /// Auto prayer blocker (free). Method/madhab/minutes default on the server from the user's time zone.
  Future<ApiUser> setPrayerBlock(bool enabled) async => _saveUser(await _req('PUT', '/me/prayer-block', {'enabled': enabled}));
  Future<String> googleConnectUrl() async => (await _req('POST', '/google/connect'))['url'] as String;
  Future<ApiUser> googleDisconnect() async => _saveUser(await _req('DELETE', '/google'));
  Future<int> googleSync() async => (await _req('POST', '/google/sync'))['synced'] as int? ?? 0;
  Future<Map<String, dynamic>> day(String date, String tz) =>
      _req('GET', '/day?date=${Uri.encodeQueryComponent(date)}&tz=${Uri.encodeQueryComponent(tz)}');
  Future<Map<String, dynamic>> overview(String date, String tz, Map<String, String> prayers) =>
      _req('POST', '/ai/overview', {'date': date, 'tz': tz, 'prayers': prayers});

  Future<void> clear() async {
    token = null;
    user = null;
    await _storage.delete(key: _tokenKey);
    await _storage.delete(key: _userKey);
  }

  Future<Map<String, dynamic>> _req(String method, String path, [Map<String, dynamic>? body]) async {
    final req = http.Request(method, Uri.parse('$kApiBase$path'))
      ..headers['Accept'] = 'application/json';
    if (body != null) {
      req.headers['Content-Type'] = 'application/json';
      req.body = jsonEncode(body);
    }
    if (token != null) req.headers['Authorization'] = 'Bearer $token';

    final http.Response res;
    try {
      res = await http.Response.fromStream(await req.send().timeout(const Duration(seconds: 15)));
    } catch (_) {
      throw ApiException(0, 'No connection. Your team is still saved on this phone.');
    }
    Map<String, dynamic> data = {};
    try {
      data = Map<String, dynamic>.from(jsonDecode(res.body) as Map);
    } catch (_) {}
    if (res.statusCode == 401) await clear();
    if (res.statusCode >= 400) {
      final errors = data['errors'];
      final first = errors is Map && errors.isNotEmpty ? (errors.values.first as List).first.toString() : null;
      throw ApiException(res.statusCode, first ?? data['message']?.toString() ?? 'Request failed (${res.statusCode})');
    }
    return data;
  }

  Future<void> register(String name, String email, String password) async =>
      _saveSession(await _req('POST', '/auth/register',
          {'name': name, 'email': email, 'password': password, 'device_name': 'mobile'}));

  Future<void> login(String email, String password) async => _saveSession(
      await _req('POST', '/auth/login', {'email': email, 'password': password, 'device_name': 'mobile'}));

  /// One-time code from the website's Google/GitHub/Microsoft sign-in (salahslot://auth?code=...).
  Future<void> exchangeHandoff(String code) async =>
      _saveSession(await _req('POST', '/auth/handoff/exchange', {'code': code, 'device_name': 'mobile'}));

  Future<void> logout() async {
    try {
      await _req('POST', '/auth/logout');
    } finally {
      await clear();
    }
  }

  /// Password users send their password; Google/GitHub/Microsoft users send confirm: DELETE.
  Future<void> deleteAccount(String password) async {
    await _req('DELETE', '/me', password == 'DELETE' ? {'confirm': 'DELETE'} : {'password': password});
    await clear();
  }

  Future<List<RemoteTeam>> teams() async => [
        for (final t in (await _req('GET', '/teams'))['data'] as List)
          RemoteTeam.fromJson(Map<String, dynamic>.from(t as Map)),
      ];

  Future<RemoteTeam> saveTeam(int? id, String name, Map<String, dynamic> data) async {
    final r = id == null
        ? await _req('POST', '/teams', {'name': name, 'data': data})
        : await _req('PUT', '/teams/$id', {'name': name, 'data': data});
    return RemoteTeam.fromJson(Map<String, dynamic>.from(r['data'] as Map));
  }

  Future<void> deleteTeam(int id) async => _req('DELETE', '/teams/$id');

  Future<List<RemoteMeeting>> meetings() async => [
        for (final m in (await _req('GET', '/meetings'))['data'] as List)
          RemoteMeeting.fromJson(Map<String, dynamic>.from(m as Map)),
      ];

  /// Returns how many invite emails were sent.
  Future<int> createMeeting(Map<String, dynamic> body) async =>
      (await _req('POST', '/meetings', body))['emails_sent'] as int? ?? 0;

  Future<void> deleteMeeting(int id) async => _req('DELETE', '/meetings/$id');
}
