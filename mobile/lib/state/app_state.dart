import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart' show ThemeMode;
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api_client.dart';
import '../data/cities.dart';
import '../engine/engine.dart';

/// App state + local persistence + auto-sync with the API when signed in.
class AppState extends ChangeNotifier {
  static const _key = 'salahslot:v1';

  DateTime date = DateTime.now();
  String viewTz = 'Asia/Karachi';
  int length = 30;
  ThemeMode themeMode = ThemeMode.system;
  static const webUrl = 'https://salahslot.avinertech.cloud/';
  bool hideIdle = true;
  Opts opts = Opts();
  List<Member> members = [
    Member.forCity('You', 'Lahore, Pakistan'),
    Member.forCity('Colleague', 'Riyadh, Saudi Arabia'),
    Member.forCity('Client', 'London, United Kingdom')..prays = false,
  ];

  // ---- account / sync ----
  final api = ApiClient();
  List<RemoteTeam> teams = [];
  List<RemoteMeeting> meetings = [];
  int? currentTeamId;
  int editedAt = 0; // epoch ms of the last local edit
  bool busy = false;
  String syncNote = '';
  bool _syncReady = false; // no pushes until the first pull finished
  bool _applyingRemote = false;
  Timer? _syncTimer;
  ApiUser? get user => api.user;

  List<Slot>? _slots;
  List<Slot> get slots => _slots ??= scoreDay(
        members: members, date: date, viewTz: viewTz, length: length, opts: opts);
  List<Slot> get best => bestSlots(slots);
  List<Slot> get visibleSlots => hideIdle ? slots.where((s) => s.anyWorking).toList() : slots;

  // ---- local persistence ----
  Future<void> load() async {
    await api.restore();
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key);
    if (raw == null) return;
    try {
      final j = jsonDecode(raw) as Map<String, dynamic>;
      viewTz = j['viewTz'] as String? ?? viewTz;
      length = j['length'] as int? ?? length;
      hideIdle = j['hideIdle'] as bool? ?? hideIdle;
      themeMode = ThemeMode.values.firstWhere((m) => m.name == j['themeMode'], orElse: () => ThemeMode.system);
      currentTeamId = j['currentTeamId'] as int?;
      editedAt = j['editedAt'] as int? ?? 0;
      opts = Opts.fromJson(Map<String, dynamic>.from(j['opts'] as Map));
      members = [for (final m in j['members'] as List) Member.fromJson(Map<String, dynamic>.from(m as Map))];
    } catch (_) {
      // Corrupt or old data: keep defaults.
    }
    _slots = null;
    notifyListeners();
  }

  Future<void> _save() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key, jsonEncode({
      'viewTz': viewTz, 'length': length, 'hideIdle': hideIdle, 'themeMode': themeMode.name,
      'currentTeamId': currentTeamId, 'editedAt': editedAt,
      'opts': opts.toJson(), 'members': [for (final m in members) m.toJson()],
    }));
  }

  /// Call after any user edit: recompute, save locally, auto-sync.
  void changed() {
    _slots = null;
    notifyListeners();
    _scheduleSync();
    _save();
  }

  void setThemeMode(ThemeMode m) {
    themeMode = m;
    notifyListeners();
    _save();
  }

  /// Same link format as the website: everything after # is base64url(JSON).
  String shareLink() {
    final payload = jsonEncode({
      'members': [for (final m in members) m.toApi()],
      'length': length,
      'opts': opts.toJson(),
    });
    return '$webUrl#${base64Url.encode(utf8.encode(payload)).replaceAll('=', '')}';
  }

  /// Loads a team from a SalahSlot share link. Returns false if the link isn't valid.
  bool importLink(String link) {
    final i = link.indexOf('#');
    if (i < 0) return false;
    try {
      final j = jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(link.substring(i + 1).trim())))) as Map<String, dynamic>;
      final list = [for (final m in j['members'] as List) Member.fromApi(Map<String, dynamic>.from(m as Map))];
      if (list.isEmpty) return false;
      members = list;
      length = j['length'] as int? ?? length;
      if (j['opts'] is Map) opts = Opts.fromJson(Map<String, dynamic>.from(j['opts'] as Map));
      currentTeamId = null; // saved as a new team when signed in, never over the current one
      changed();
      return true;
    } catch (_) {
      return false;
    }
  }

  void addMember() {
    if (members.length >= 20) return;
    members.add(Member.forCity('Person ${members.length + 1}', 'Dubai, UAE'));
    changed();
  }

  void removeMember(int i) {
    if (members.length <= 1) return;
    members.removeAt(i);
    changed();
  }

  // ---- auto-sync ----
  String _now() {
    final z = zoned(DateTime.now().millisecondsSinceEpoch, viewTz);
    return z.hm;
  }

  void _note(String s) {
    syncNote = s;
    notifyListeners();
  }

  Map<String, dynamic> _teamPayload() => {
        'length': length,
        'opts': opts.toJson(),
        'members': [for (final m in members) m.toApi()],
      };

  void _scheduleSync() {
    if (_applyingRemote || !_syncReady || api.token == null) return;
    editedAt = DateTime.now().millisecondsSinceEpoch;
    _syncTimer?.cancel();
    _syncTimer = Timer(const Duration(milliseconds: 1200), () => _push().catchError(_offline));
  }

  void _offline(Object e) => _note(e is ApiException && e.status > 0 ? e.message : 'Offline, saved on this phone');

  Future<void> _push({String? newName}) async {
    if (api.token == null) return;
    _note('Saving…');
    final cur = teams.where((t) => t.id == currentTeamId).firstOrNull;
    final saved = await api.saveTeam(newName == null ? cur?.id : null, newName ?? cur?.name ?? 'My team', _teamPayload());
    currentTeamId = saved.id;
    editedAt = saved.updatedAt;
    teams = [saved, ...teams.where((t) => t.id != saved.id)];
    await _save();
    _note('Synced ✓ ${_now()}');
  }

  void loadTeam(RemoteTeam t) {
    _applyingRemote = true;
    currentTeamId = t.id;
    editedAt = t.updatedAt;
    length = t.data['length'] as int;
    opts = Opts.fromJson(Map<String, dynamic>.from(t.data['opts'] as Map));
    members = [for (final m in t.data['members'] as List) Member.fromApi(Map<String, dynamic>.from(m as Map))];
    changed();
    _applyingRemote = false;
  }

  /// Pull on start / sign-in. Newer side wins.
  Future<void> refreshUser() async {
    await api.me();
    notifyListeners();
  }

  Future<void> refreshTeams() async {
    _syncReady = false;
    if (api.token == null) return;
    try {
      teams = await api.teams();
      final remote = teams.where((t) => t.id == currentTeamId).firstOrNull;
      if (remote != null) {
        if (remote.updatedAt > editedAt) {
          loadTeam(remote);
        } else {
          await _push();
        }
      } else if (teams.isNotEmpty) {
        loadTeam(teams.first);
      } else {
        await _push(newName: 'My team');
      }
      _syncReady = true;
      meetings = await api.meetings();
      _note('Synced ✓ ${_now()}');
    } catch (e) {
      _offline(e);
    }
  }

  Future<void> refreshMeetings() async {
    if (api.token == null) return;
    meetings = await api.meetings();
    notifyListeners();
  }

  Future<T> _run<T>(Future<T> Function() f) async {
    busy = true;
    notifyListeners();
    try {
      return await f();
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<void> login(String email, String password) => _run(() async {
        await api.login(email, password);
        await refreshTeams();
      });

  static const socialSignInUrl = '${webUrl}signin/?handoff=salahslot%3A%2F%2Fauth';

  /// Called from the salahslot://auth?code=... deep link.
  Future<void> loginWithHandoff(String code) => _run(() async {
        await api.exchangeHandoff(code);
        await refreshTeams();
      });

  Future<void> register(String name, String email, String password) => _run(() async {
        await api.register(name, email, password);
        await refreshTeams();
      });

  void _signedOut() {
    teams = [];
    meetings = [];
    currentTeamId = null;
    _syncReady = false;
    syncNote = '';
    _save();
  }

  Future<void> logout() => _run(() async {
        await api.logout();
        _signedOut();
      });

  Future<void> deleteAccount(String password) => _run(() async {
        await api.deleteAccount(password);
        _signedOut();
      });

  Future<void> newTeam(String name) => _run(() => _push(newName: name));

  Future<void> renameTeam(RemoteTeam t, String name) => _run(() async {
        final saved = await api.saveTeam(t.id, name, t.id == currentTeamId ? _teamPayload() : t.data);
        teams = [for (final x in teams) x.id == saved.id ? saved : x];
      });

  Future<void> deleteTeam(RemoteTeam t) => _run(() async {
        await api.deleteTeam(t.id);
        teams = teams.where((x) => x.id != t.id).toList();
        if (currentTeamId == t.id) currentTeamId = null;
        await _save();
      });

  /// Save a meeting on the server; optionally email invites. Returns emails sent.
  Future<int> scheduleMeeting({
    required Slot slot,
    required String title,
    String? link,
    required bool send,
  }) =>
      _run(() async {
        final sent = await api.createMeeting({
          'title': title,
          'starts_at': DateTime.fromMillisecondsSinceEpoch(slot.t, isUtc: true).toIso8601String(),
          'length': length,
          'link': (link == null || link.isEmpty) ? null : link,
          'team_id': currentTeamId,
          'view_tz': viewTz,
          'attendees': [
            for (final m in members)
              {'name': m.name, 'email': m.email, 'city': m.city, 'tz': findCity(m.city).tz},
          ],
          'send': send,
        });
        await refreshMeetings();
        return sent;
      });

  Future<void> deleteMeeting(RemoteMeeting m) => _run(() async {
        await api.deleteMeeting(m.id);
        await refreshMeetings();
      });
}
