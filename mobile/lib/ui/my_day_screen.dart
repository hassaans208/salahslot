import 'package:flutter/material.dart';

import '../state/app_state.dart';
import '../state/day_state.dart';

class MyDayScreen extends StatefulWidget {
  final AppState state;
  const MyDayScreen({super.key, required this.state});
  @override
  State<MyDayScreen> createState() => _MyDayScreenState();
}

class _MyDayScreenState extends State<MyDayScreen> with WidgetsBindingObserver {
  late final DayState day = DayState(widget.state);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    day.load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    day.dispose();
    super.dispose();
  }

  // Coming back from Google's consent page in the browser: refresh connection state
  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed) day.load();
  }

  void _snack(String m) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: day,
      builder: (context, _) {
        final u = widget.state.user;
        final o = day.overview;
        final d = day.day;
        final items = <(String, String, bool)>[
          if (d != null)
            for (final m in d['meetings'] as List) ((m as Map)['local_start'] as String, m['title'] as String, false),
          if (d != null)
            for (final e in d['events'] as List)
              if ((e as Map)['from_salahslot'] != true)
                (e['all_day'] == true ? 'all day' : '${e['local_start']}–${e['local_end']}', e['title'] as String, true),
        ]..sort((a, b) => a.$1.compareTo(b.$1));
        final gErr = d?['google'] is Map ? (d!['google'] as Map)['error'] as String? : null;

        return Scaffold(
          appBar: AppBar(title: Text('My day · ${day.dateStr}')),
          body: RefreshIndicator(
            onRefresh: day.load,
            child: ListView(padding: const EdgeInsets.all(16), children: [
              FilledButton.icon(
                onPressed: day.loading ? null : day.runOverview,
                icon: const Icon(Icons.auto_awesome),
                label: const Text('AI overview'),
              ),
              if (day.loading) const Padding(padding: EdgeInsets.all(12), child: LinearProgressIndicator()),
              if (day.error != null) Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(day.error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
              ),
              if (o != null)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(o['headline'] as String? ?? '', style: Theme.of(context).textTheme.titleMedium),
                      const SizedBox(height: 4),
                      Text(o['summary'] as String? ?? ''),
                      for (final c in (o['conflicts'] as List? ?? const []))
                        Padding(padding: const EdgeInsets.only(top: 6), child: Text('⚠ $c', style: const TextStyle(color: Colors.orange))),
                      for (final s in (o['suggestions'] as List? ?? const []))
                        Padding(padding: const EdgeInsets.only(top: 6), child: Text('• $s')),
                      if (day.cached)
                        const Padding(
                          padding: EdgeInsets.only(top: 8),
                          child: Text('Saved summary. It refreshes when your schedule changes.',
                              style: TextStyle(fontSize: 12, color: Colors.grey)),
                        ),
                    ]),
                  ),
                ),
              const SizedBox(height: 8),
              Wrap(spacing: 8, runSpacing: 8, children: [
                OutlinedButton.icon(
                  icon: const Icon(Icons.place_outlined),
                  label: Text(u?.location != null ? '${u!.location!['label'] ?? 'Location set'} · clear' : 'Use my location'),
                  onPressed: day.loading
                      ? null
                      : () async {
                          if (u?.location != null) {
                            await day.clearLocation();
                          } else {
                            final city = await day.useLocation();
                            if (city != null && mounted) _snack('Location saved: near $city');
                          }
                          setState(() {});
                        },
                ),
                OutlinedButton.icon(
                  icon: const Icon(Icons.event),
                  label: Text(u?.googleEmail != null ? 'Google: ${u!.googleEmail} · disconnect' : 'Connect Google Calendar'),
                  onPressed: day.loading
                      ? null
                      : () async {
                          if (u?.googleEmail != null) {
                            await day.disconnectGoogle();
                          } else {
                            await day.connectGoogle();
                          }
                          setState(() {});
                        },
                ),
                if (u?.googleEmail != null)
                  TextButton(
                    onPressed: day.loading
                        ? null
                        : () async {
                            final n = await day.syncGoogle();
                            if (n != null && mounted) _snack('$n meetings synced to Google Calendar');
                          },
                    child: const Text('Sync now'),
                  ),
              ]),
              const SizedBox(height: 8),
              Card(
                child: SwitchListTile(
                  value: u?.prayerBlockOn ?? false,
                  title: const Text('Block my prayer times'),
                  subtitle: Text(_prayerBlockNote(u)),
                  secondary: const Icon(Icons.mosque_outlined),
                  onChanged: day.loading || u == null || ((u.location == null || u.googleEmail == null) && !u.prayerBlockOn)
                      ? null
                      : (on) async {
                          await day.setPrayerBlock(on);
                          if (mounted) setState(() {});
                          if (on && day.error == null && mounted) _snack('Prayer times will show as busy in Google Calendar shortly');
                        },
                ),
              ),
              const Padding(
                padding: EdgeInsets.only(top: 20, bottom: 6),
                child: Text('Schedule', style: TextStyle(fontWeight: FontWeight.w700)),
              ),
              if (gErr != null) Text(gErr, style: const TextStyle(color: Colors.orange)),
              if (d != null && items.isEmpty) const Text('Nothing scheduled for this day.'),
              for (final i in items)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: SizedBox(width: 92, child: Text(i.$1)),
                  title: Text(i.$2),
                  trailing: Chip(label: Text(i.$3 ? 'Google' : 'SalahSlot'), visualDensity: VisualDensity.compact),
                ),
              const SizedBox(height: 16),
              const Text(
                'AI overview sends your SalahSlot meeting titles, names, cities and times to Google Gemini. Never emails, links or Google Calendar data.',
                style: TextStyle(fontSize: 12, color: Colors.grey),
              ),
            ]),
          ),
        );
      },
    );
  }

  String _prayerBlockNote(dynamic u) {
    if (u == null) return '';
    final pb = u.prayerBlock as Map<String, dynamic>?;
    if (u.location == null || u.googleEmail == null) return 'Free · needs your location and Google Calendar (above)';
    if (pb == null || pb['enabled'] != true) return 'Free · adds a busy block for each prayer in Google Calendar';
    if (pb['error'] != null) return "Couldn't update your calendar: ${pb['error']}";
    return pb['synced_at'] != null ? 'On · next 7 days blocked in Google Calendar' : 'On · adding the next 7 days…';
  }
}
