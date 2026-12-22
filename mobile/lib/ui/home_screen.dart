import 'dart:convert';

import 'package:cross_file/cross_file.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/cities.dart';
import '../engine/engine.dart';
import '../state/app_state.dart';
import 'account_screen.dart';
import 'member_sheet.dart';
import 'theme.dart';

String fmtMinutes(int m) => '${(m ~/ 60).toString().padLeft(2, '0')}:${(m % 60).toString().padLeft(2, '0')}';
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

Future<void> openWeb(String path) =>
    launchUrl(Uri.parse('${AppState.webUrl}${path.startsWith('/') ? path.substring(1) : path}'), mode: LaunchMode.externalApplication);

class HomeScreen extends StatelessWidget {
  final AppState state;
  const HomeScreen({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) => Scaffold(
        appBar: AppBar(
          title: Row(children: [
            Container(
              width: 22, height: 22,
              decoration: BoxDecoration(shape: BoxShape.circle, color: Theme.of(context).colorScheme.secondary),
            ),
            const SizedBox(width: 10),
            const Text('SalahSlot', style: TextStyle(fontWeight: FontWeight.w800)),
          ]),
          actions: [_Menu(state: state)],
        ),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: state.members.length >= 20 ? null : state.addMember,
          icon: const Icon(Icons.person_add_alt_1),
          label: const Text('Add person'),
        ),
        body: SafeArea(
          child: RefreshIndicator(
            onRefresh: () async {
              try {
                await state.refreshTeams();
              } catch (_) {}
            },
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 100),
              children: [
                Text('Meetings that never clash with prayer.',
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(height: 12),
                _SettingsChips(state: state),
                _Section(
                  title: 'Best times',
                  trailing: Text(state.viewTz, style: TextStyle(color: Palette.of(context).muted, fontSize: 12)),
                ),
                _BestTimes(state: state),
                _Section(
                  title: 'Team · ${state.members.length}',
                  trailing: state.syncNote.isEmpty
                      ? null
                      : Text(state.syncNote, style: TextStyle(color: Palette.of(context).muted, fontSize: 12)),
                ),
                for (var i = 0; i < state.members.length; i++) _MemberTile(state: state, index: i),
                const SizedBox(height: 8),
                _DayGrid(state: state),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Section extends StatelessWidget {
  final String title;
  final Widget? trailing;
  const _Section({required this.title, this.trailing});
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 22, bottom: 8),
        child: Row(children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
          const Spacer(),
          if (trailing != null) Flexible(child: trailing!),
        ]),
      );
}

// ---- top-right menu ---------------------------------------------------------
class _Menu extends StatelessWidget {
  final AppState state;
  const _Menu({required this.state});

  Future<void> _import(BuildContext context) async {
    final ctl = TextEditingController();
    final link = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Import team from link'),
        content: TextField(
          controller: ctl,
          autofocus: true,
          maxLines: 3,
          decoration: const InputDecoration(hintText: 'Paste a SalahSlot share link'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, ctl.text), child: const Text('Import')),
        ],
      ),
    );
    if (link == null || link.trim().isEmpty || !context.mounted) return;
    final ok = state.importLink(link);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(ok ? 'Team imported' : 'That is not a valid SalahSlot link')));
  }

  Future<void> _theme(BuildContext context) async {
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Theme'),
        content: ListenableBuilder(
          listenable: state,
          builder: (ctx, _) => SegmentedButton<ThemeMode>(
            segments: const [
              ButtonSegment(value: ThemeMode.system, label: Text('System'), icon: Icon(Icons.brightness_auto)),
              ButtonSegment(value: ThemeMode.light, label: Text('Light'), icon: Icon(Icons.light_mode)),
              ButtonSegment(value: ThemeMode.dark, label: Text('Dark'), icon: Icon(Icons.dark_mode)),
            ],
            selected: {state.themeMode},
            onSelectionChanged: (s) => state.setThemeMode(s.first),
          ),
        ),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Done'))],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<String>(
      tooltip: 'More',
      onSelected: (v) async {
        switch (v) {
          case 'share':
            await SharePlus.instance.share(ShareParams(
              text: 'Plan meetings around prayer times with my team on SalahSlot:\n${state.shareLink()}',
              subject: 'SalahSlot team',
            ));
          case 'import':
            await _import(context);
          case 'theme':
            await _theme(context);
          case 'privacy':
            await openWeb('/privacy/');
          case 'terms':
            await openWeb('/terms/');
          case 'about':
            await openWeb('/about/');
        }
      },
      itemBuilder: (_) => const [
        PopupMenuItem(value: 'share', child: ListTile(leading: Icon(Icons.share), title: Text('Share team link'))),
        PopupMenuItem(value: 'import', child: ListTile(leading: Icon(Icons.link), title: Text('Import from link'))),
        PopupMenuItem(value: 'theme', child: ListTile(leading: Icon(Icons.palette_outlined), title: Text('Theme'))),
        PopupMenuDivider(),
        PopupMenuItem(value: 'about', child: ListTile(leading: Icon(Icons.help_outline), title: Text('How it works'))),
        PopupMenuItem(value: 'privacy', child: ListTile(leading: Icon(Icons.privacy_tip_outlined), title: Text('Privacy policy'))),
        PopupMenuItem(value: 'terms', child: ListTile(leading: Icon(Icons.description_outlined), title: Text('Terms of service'))),
      ],
    );
  }
}

// ---- settings as compact chips ---------------------------------------------
class _SettingsChips extends StatelessWidget {
  final AppState state;
  const _SettingsChips({required this.state});

  @override
  Widget build(BuildContext context) {
    final d = state.date;
    final zones = {...cities.map((c) => c.tz), 'UTC'}.toList()..sort();
    return Wrap(spacing: 8, runSpacing: 8, children: [
      ActionChip(
        avatar: const Icon(Icons.calendar_today, size: 16),
        label: Text('${kDays[d.weekday - 1]} ${d.day} ${_months[d.month - 1]}'),
        onPressed: () async {
          final picked = await showDatePicker(context: context, initialDate: d, firstDate: DateTime(2020), lastDate: DateTime(2100));
          if (picked != null) {
            state.date = picked;
            state.changed();
          }
        },
      ),
      ActionChip(
        avatar: const Icon(Icons.public, size: 16),
        label: Text(state.viewTz.split('/').last.replaceAll('_', ' ')),
        onPressed: () => showModalBottomSheet<void>(
          context: context,
          showDragHandle: true,
          builder: (ctx) => ListView(children: [
            const Padding(padding: EdgeInsets.fromLTRB(20, 0, 20, 8), child: Text('Show times in', style: TextStyle(fontWeight: FontWeight.w700))),
            for (final z in zones)
              ListTile(
                title: Text(z),
                trailing: z == state.viewTz ? const Icon(Icons.check) : null,
                onTap: () {
                  state.viewTz = z;
                  state.changed();
                  Navigator.pop(ctx);
                },
              ),
          ]),
        ),
      ),
      _PickChip(
        icon: Icons.timer_outlined,
        label: '${state.length} min',
        values: const [15, 30, 45, 60, 90],
        format: (v) => '$v min meeting',
        onPick: (v) {
          state.length = v;
          state.changed();
        },
      ),
      _PickChip(
        icon: Icons.shield_moon_outlined,
        label: 'Buffer ${state.opts.after}m',
        values: const [15, 20, 30, 45],
        format: (v) => '$v min after prayer',
        onPick: (v) {
          state.opts.after = v;
          state.changed();
        },
      ),
      FilterChip(
        label: const Text("Jumu'ah"),
        selected: state.opts.jumuah,
        onSelected: (v) {
          state.opts.jumuah = v;
          state.changed();
        },
      ),
      FilterChip(
        label: const Text('Ramadan'),
        selected: state.opts.ramadan,
        onSelected: (v) {
          state.opts.ramadan = v;
          state.changed();
        },
      ),
      FilterChip(
        label: const Text('Weekends'),
        selected: state.opts.weekendOff,
        onSelected: (v) {
          state.opts.weekendOff = v;
          state.changed();
        },
      ),
    ]);
  }
}

class _PickChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final List<int> values;
  final String Function(int) format;
  final ValueChanged<int> onPick;
  const _PickChip({required this.icon, required this.label, required this.values, required this.format, required this.onPick});

  @override
  Widget build(BuildContext context) => PopupMenuButton<int>(
        onSelected: onPick,
        itemBuilder: (_) => [for (final v in values) PopupMenuItem(value: v, child: Text(format(v)))],
        child: Chip(avatar: Icon(icon, size: 16), label: Text(label)),
      );
}

// ---- team -------------------------------------------------------------------
class _MemberTile extends StatelessWidget {
  final AppState state;
  final int index;
  const _MemberTile({required this.state, required this.index});

  @override
  Widget build(BuildContext context) {
    final m = state.members[index];
    final c = findCity(m.city);
    final scheme = Theme.of(context).colorScheme;
    return Card(
      child: ListTile(
        contentPadding: const EdgeInsets.fromLTRB(14, 4, 4, 4),
        leading: CircleAvatar(
          backgroundColor: m.prays ? scheme.secondary : scheme.surfaceContainerHighest,
          foregroundColor: m.prays ? Colors.white : scheme.onSurface,
          child: Text(m.name.isEmpty ? '?' : m.name[0].toUpperCase(), style: const TextStyle(fontWeight: FontWeight.bold)),
        ),
        title: Text(m.name, style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Text('${c.name} · ${fmtMinutes(m.start)}–${fmtMinutes(m.end)}${m.prays ? ' · prays' : ''}'
            '${(m.email ?? '').isNotEmpty ? ' · ✉' : ''}'),
        trailing: IconButton(
          icon: const Icon(Icons.close),
          tooltip: 'Remove',
          onPressed: state.members.length > 1 ? () => state.removeMember(index) : null,
        ),
        onTap: () => showMemberSheet(context, state, index),
      ),
    );
  }
}

// ---- results ----------------------------------------------------------------
class _BestTimes extends StatelessWidget {
  final AppState state;
  const _BestTimes({required this.state});

  @override
  Widget build(BuildContext context) {
    final best = state.best;
    final n = state.members.length;
    final p = Palette.of(context);
    if (best.isEmpty) {
      return const Padding(padding: EdgeInsets.all(8), child: Text('Nobody is working on this day. Try another date.'));
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (best.first.free != n)
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Text('No time fits everyone. These are the closest.', style: TextStyle(color: p.bad)),
        ),
      SizedBox(
        height: 112,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          itemCount: best.length,
          separatorBuilder: (_, __) => const SizedBox(width: 10),
          itemBuilder: (context, i) {
            final s = best[i];
            final all = s.free == n;
            final fg = all ? p.ok : p.partInk;
            return InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: () => showSlotSheet(context, state, s),
              child: Container(
                width: 150,
                padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                decoration: BoxDecoration(color: all ? p.okBg : p.partBg, borderRadius: BorderRadius.circular(14)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  // Scales down instead of overflowing on small screens / large text settings
                  Expanded(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text(s.label.hm, style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800)),
                    ),
                  ),
                  Row(children: [
                    Icon(all ? Icons.check_circle : Icons.people_outline, size: 16, color: fg),
                    const SizedBox(width: 4),
                    Expanded(
                      child: Text('${s.free}/$n free', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, color: fg)),
                    ),
                  ]),
                ]),
              ),
            );
          },
        ),
      ),
    ]);
  }
}

class _DayGrid extends StatelessWidget {
  final AppState state;
  const _DayGrid({required this.state});

  @override
  Widget build(BuildContext context) {
    final n = state.members.length;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        title: const Text('Full day view', style: TextStyle(fontWeight: FontWeight.w600)),
        shape: const Border(),
        children: [
          SwitchListTile(
            dense: true,
            title: const Text('Hide hours when nobody is working'),
            value: state.hideIdle,
            onChanged: (v) {
              state.hideIdle = v;
              state.changed();
            },
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: DataTable(
              showCheckboxColumn: false,
              columnSpacing: 12,
              headingRowHeight: 48,
              dataRowMinHeight: 36,
              dataRowMaxHeight: 40,
              columns: [
                const DataColumn(label: Text('Time')),
                const DataColumn(label: Text('Free')),
                for (final m in state.members)
                  DataColumn(label: Text('${m.name}\n${findCity(m.city).name}', style: const TextStyle(fontSize: 12))),
              ],
              rows: [
                for (final s in state.visibleSlots)
                  DataRow(
                    onSelectChanged: (_) => showSlotSheet(context, state, s),
                    cells: [
                      DataCell(Text(s.label.hm)),
                      DataCell(Text('${s.free}/$n', style: const TextStyle(fontWeight: FontWeight.w700))),
                      for (final st in s.statuses) DataCell(_StatusChip(st)),
                    ],
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _StatusChip extends StatelessWidget {
  final Status st;
  const _StatusChip(this.st);
  @override
  Widget build(BuildContext context) {
    final p = Palette.of(context);
    final bg = st.ok ? p.okBg : st.reason == 'prayer' ? p.partBg : p.badBg;
    final fg = st.ok ? p.ok : st.reason == 'prayer' ? p.partInk : p.bad;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
      child: Text('${st.local.hm} · ${st.text}', style: TextStyle(color: fg, fontSize: 12)),
    );
  }
}

// ---- slot details: schedule, invites, .ics, copy ------------------------------
void showSlotSheet(BuildContext context, AppState state, Slot s) {
  final title = TextEditingController(text: 'Team sync');
  final link = TextEditingController();
  var send = true;
  String? error;

  List<String> peopleLines() => [
        for (var i = 0; i < state.members.length; i++)
          '${state.members[i].name}: ${s.statuses[i].local.wd} ${s.statuses[i].local.hm} (${findCity(state.members[i].city).name})',
      ];
  String invite() {
    final join = link.text.trim().isEmpty ? '' : '\nJoin: ${link.text.trim()}';
    return '${title.text} (${state.length} min)\n${peopleLines().map((l) => '• $l').join('\n')}$join\nPlanned around prayer times with SalahSlot';
  }

  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setLocal) {
        final p = Palette.of(ctx);
        final withEmail = state.members.where((m) => (m.email ?? '').isNotEmpty).length;
        Future<void> schedule() async {
          if (state.user == null) {
            Navigator.pop(ctx);
            Navigator.push(context, MaterialPageRoute<void>(builder: (_) => AccountScreen(state: state)));
            return;
          }
          final l = link.text.trim();
          if (l.isNotEmpty && !l.startsWith('https://')) {
            setLocal(() => error = 'The link must start with https://');
            return;
          }
          try {
            final sent = await state.scheduleMeeting(
                slot: s, title: title.text.trim().isEmpty ? 'Meeting' : title.text.trim(), link: l, send: send && withEmail > 0);
            if (ctx.mounted) Navigator.pop(ctx);
            if (context.mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text(sent > 0 ? 'Scheduled. $sent invite${sent > 1 ? 's' : ''} sent' : 'Scheduled')));
            }
          } catch (e) {
            setLocal(() => error = e.toString());
          }
        }

        Future<void> shareIcs() async {
          final ics = buildIcs(
            startMs: s.t, lengthMin: state.length,
            title: title.text.trim().isEmpty ? 'Meeting' : title.text.trim(),
            people: peopleLines(), link: link.text.trim(),
          );
          await SharePlus.instance.share(ShareParams(
            files: [XFile.fromData(utf8.encode(ics), mimeType: 'text/calendar')],
            fileNameOverrides: const ['meeting.ics'],
            subject: title.text,
          ));
        }

        return Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.of(ctx).viewInsets.bottom),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${s.label.hm} · ${state.length} min', style: Theme.of(ctx).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
              Text(state.viewTz, style: TextStyle(color: p.muted)),
              const SizedBox(height: 8),
              for (var i = 0; i < state.members.length; i++)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(s.statuses[i].ok ? Icons.check_circle : Icons.do_not_disturb_on, color: s.statuses[i].ok ? p.ok : p.bad),
                  title: Text(state.members[i].name),
                  subtitle: Text('${s.statuses[i].local.wd} ${s.statuses[i].local.hm} in ${findCity(state.members[i].city).name}'
                      '${s.statuses[i].ok ? '' : ' (${s.statuses[i].text})'}'),
                ),
              const SizedBox(height: 8),
              TextField(controller: title, maxLength: 120, decoration: const InputDecoration(labelText: 'Meeting title')),
              const SizedBox(height: 4),
              TextField(
                controller: link,
                keyboardType: TextInputType.url,
                decoration: const InputDecoration(labelText: 'Meeting link (Meet, Teams, Zoom)', hintText: 'https://meet.google.com/...'),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Email invites'),
                subtitle: Text(withEmail == 0
                    ? 'Add emails to people first (tap a person)'
                    : '$withEmail ${withEmail == 1 ? 'person has' : 'people have'} an email'),
                value: send && withEmail > 0,
                onChanged: withEmail == 0 ? null : (v) => setLocal(() => send = v),
              ),
              if (error != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(error!, style: TextStyle(color: p.bad))),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  icon: const Icon(Icons.event_available),
                  label: Text(state.user == null ? 'Sign in to schedule' : 'Schedule'),
                  onPressed: state.busy ? null : schedule,
                ),
              ),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(child: OutlinedButton.icon(icon: const Icon(Icons.event), label: const Text('Calendar file'), onPressed: shareIcs)),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    icon: const Icon(Icons.copy),
                    label: const Text('Copy invite'),
                    onPressed: () async {
                      await Clipboard.setData(ClipboardData(text: invite()));
                      if (ctx.mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Invite copied')));
                    },
                  ),
                ),
              ]),
            ]),
          ),
        );
      },
    ),
  );
}
