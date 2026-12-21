import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../data/cities.dart';
import '../engine/engine.dart';
import '../state/app_state.dart';
import 'account_screen.dart';
import 'member_sheet.dart';
import 'my_day_screen.dart';

const _okBg = Color(0xFFE3F4EA);
const _ok = Color(0xFF1F8A5B);
const _partBg = Color(0xFFF6ECD6);
const _badBg = Color(0xFFF3E1DF);
const _bad = Color(0xFF9A4A42);

class HomeScreen extends StatelessWidget {
  final AppState state;
  const HomeScreen({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) => Scaffold(
        appBar: AppBar(
          title: const Text('SalahSlot', style: TextStyle(fontWeight: FontWeight.w800)),
          backgroundColor: Colors.transparent,
          actions: [
            if (state.user != null)
              IconButton(
                icon: const Icon(Icons.today),
                tooltip: 'My day',
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute<void>(builder: (_) => MyDayScreen(state: state)),
                ),
              ),
            TextButton.icon(
              icon: Icon(state.user == null ? Icons.login : Icons.cloud_done),
              label: Text(state.user == null ? 'Sign in' : 'Teams'),
              onPressed: () => Navigator.push(
                context,
                MaterialPageRoute<void>(builder: (_) => AccountScreen(state: state)),
              ),
            ),
          ],
        ),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: state.members.length >= 20 ? null : state.addMember,
          icon: const Icon(Icons.person_add_alt_1),
          label: const Text('Add person'),
        ),
        body: SafeArea(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 96),
            children: [
              Text('Meetings that never clash with prayer.',
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.w800, color: Theme.of(context).colorScheme.primary)),
              const SizedBox(height: 12),
              _Settings(state: state),
              _SectionTitle('Team (${state.members.length})', subtitle: state.syncNote.isEmpty ? null : state.syncNote),
              for (var i = 0; i < state.members.length; i++) _MemberTile(state: state, index: i),
              _SectionTitle('Best times', subtitle: 'shown in ${state.viewTz}'),
              _BestTimes(state: state),
              const SizedBox(height: 8),
              _DayGrid(state: state),
            ],
          ),
        ),
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  final String text;
  final String? subtitle;
  const _SectionTitle(this.text, {this.subtitle});
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 20, bottom: 6),
        child: Row(children: [
          Text(text, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
          if (subtitle != null) ...[
            const SizedBox(width: 8),
            Flexible(child: Text(subtitle!, style: const TextStyle(color: Colors.black54, fontSize: 12))),
          ],
        ]),
      );
}

// ---- settings --------------------------------------------------------------
class _Settings extends StatelessWidget {
  final AppState state;
  const _Settings({required this.state});

  @override
  Widget build(BuildContext context) {
    final zones = {...cities.map((c) => c.tz), 'UTC'}.toList()..sort();
    if (!zones.contains(state.viewTz)) zones.insert(0, state.viewTz);
    final d = state.date;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(children: [
          Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
            OutlinedButton.icon(
              icon: const Icon(Icons.calendar_today, size: 18),
              label: Text('${kDays[d.weekday - 1]} ${d.day}/${d.month}/${d.year}'),
              onPressed: () async {
                final picked = await showDatePicker(
                  context: context,
                  initialDate: d,
                  firstDate: DateTime(2020),
                  lastDate: DateTime(2100),
                );
                if (picked != null) {
                  state.date = picked;
                  state.changed();
                }
              },
            ),
            _Labeled('Times in', DropdownButton<String>(
              value: state.viewTz,
              items: [for (final z in zones) DropdownMenuItem(value: z, child: Text(z))],
              onChanged: (v) {
                state.viewTz = v!;
                state.changed();
              },
            )),
            _Labeled('Length', DropdownButton<int>(
              value: state.length,
              items: [for (final n in [15, 30, 45, 60, 90]) DropdownMenuItem(value: n, child: Text('$n min'))],
              onChanged: (v) {
                state.length = v!;
                state.changed();
              },
            )),
            _Labeled('Prayer buffer', DropdownButton<int>(
              value: state.opts.after,
              items: [for (final n in [15, 20, 30, 45]) DropdownMenuItem(value: n, child: Text('$n min'))],
              onChanged: (v) {
                state.opts.after = v!;
                state.changed();
              },
            )),
          ]),
          _Switch("Jumu'ah on Fridays (75 min)", state.opts.jumuah, (v) {
            state.opts.jumuah = v;
            state.changed();
          }),
          _Switch('Ramadan mode (protect iftar)', state.opts.ramadan, (v) {
            state.opts.ramadan = v;
            state.changed();
          }),
          _Switch('Respect weekends', state.opts.weekendOff, (v) {
            state.opts.weekendOff = v;
            state.changed();
          }),
        ]),
      ),
    );
  }
}

class _Labeled extends StatelessWidget {
  final String label;
  final Widget child;
  const _Labeled(this.label, this.child);
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Text('$label ', style: const TextStyle(color: Colors.black54)),
        child,
      ]);
}

class _Switch extends StatelessWidget {
  final String label;
  final bool value;
  final ValueChanged<bool> onChanged;
  const _Switch(this.label, this.value, this.onChanged);
  @override
  Widget build(BuildContext context) => SwitchListTile(
        dense: true,
        contentPadding: EdgeInsets.zero,
        title: Text(label),
        value: value,
        onChanged: onChanged,
      );
}

// ---- team ------------------------------------------------------------------
String fmtMinutes(int m) => '${(m ~/ 60).toString().padLeft(2, '0')}:${(m % 60).toString().padLeft(2, '0')}';

class _MemberTile extends StatelessWidget {
  final AppState state;
  final int index;
  const _MemberTile({required this.state, required this.index});

  @override
  Widget build(BuildContext context) {
    final m = state.members[index];
    final c = findCity(m.city);
    return Card(
      child: ListTile(
        leading: CircleAvatar(
          backgroundColor: m.prays ? const Color(0xFFC8963E) : Colors.blueGrey.shade100,
          child: Text(m.name.isEmpty ? '?' : m.name[0].toUpperCase(),
              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
        ),
        title: Text(m.name),
        subtitle: Text('${c.name} · ${fmtMinutes(m.start)}–${fmtMinutes(m.end)}${m.prays ? ' · prays' : ''}'),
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

// ---- results ---------------------------------------------------------------
class _BestTimes extends StatelessWidget {
  final AppState state;
  const _BestTimes({required this.state});

  @override
  Widget build(BuildContext context) {
    final best = state.best;
    final n = state.members.length;
    if (best.isEmpty) {
      return const Padding(
        padding: EdgeInsets.all(8),
        child: Text('Nobody is working on this day. Try another date.'),
      );
    }
    final everyone = best.first.free == n;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (!everyone)
        const Padding(
          padding: EdgeInsets.only(bottom: 6),
          child: Text('No slot fits everyone. These are the closest.', style: TextStyle(color: _bad)),
        ),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final s in best)
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: () => showSlotSheet(context, state, s),
            child: Container(
              width: 160,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: s.free == n ? _okBg : _partBg,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(s.label.hm,
                    style: TextStyle(
                        fontSize: 22, fontWeight: FontWeight.w800, color: Theme.of(context).colorScheme.primary)),
                Text('${s.free}/$n free', style: const TextStyle(fontSize: 12, color: Colors.black54)),
              ]),
            ),
          ),
      ]),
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
    final bg = st.ok ? _okBg : st.reason == 'prayer' ? _partBg : _badBg;
    final fg = st.ok ? _ok : st.reason == 'prayer' ? Colors.brown : _bad;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
      child: Text('${st.local.hm} · ${st.text}', style: TextStyle(color: fg, fontSize: 12)),
    );
  }
}

// ---- slot details ------------------------------------------------------------
void showSlotSheet(BuildContext context, AppState state, Slot s) {
  final title = TextEditingController(text: 'Team sync');
  final link = TextEditingController();
  var send = true;
  String? error;
  String invite() {
    final lines = [
      for (var i = 0; i < state.members.length; i++)
        '• ${state.members[i].name}: ${s.statuses[i].local.wd} ${s.statuses[i].local.hm} (${findCity(state.members[i].city).name})',
    ];
    final join = link.text.trim().isEmpty ? '' : '\nJoin: ${link.text.trim()}';
    return '${title.text} (${state.length} min)\n${lines.join('\n')}$join\nPlanned around prayer times with SalahSlot';
  }

  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setLocal) {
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
                slot: s, title: title.text.trim().isEmpty ? 'Meeting' : title.text.trim(), link: l, send: send);
            if (ctx.mounted) Navigator.pop(ctx);
            if (context.mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text(sent > 0 ? 'Scheduled. $sent invite${sent > 1 ? 's' : ''} sent' : 'Scheduled')));
            }
          } catch (e) {
            setLocal(() => error = e.toString());
          }
        }

        return Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.of(ctx).viewInsets.bottom),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${s.label.hm} · ${state.length} min', style: Theme.of(ctx).textTheme.titleLarge),
              Text(state.viewTz, style: const TextStyle(color: Colors.black54)),
              const SizedBox(height: 8),
              for (var i = 0; i < state.members.length; i++)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(s.statuses[i].ok ? Icons.check_circle : Icons.do_not_disturb_on,
                      color: s.statuses[i].ok ? _ok : _bad),
                  title: Text(state.members[i].name),
                  subtitle: Text(
                      '${s.statuses[i].local.wd} ${s.statuses[i].local.hm} in ${findCity(state.members[i].city).name}'
                      '${s.statuses[i].ok ? '' : ' (${s.statuses[i].text})'}'),
                ),
              TextField(controller: title, maxLength: 120, decoration: const InputDecoration(labelText: 'Meeting title')),
              TextField(
                controller: link,
                keyboardType: TextInputType.url,
                decoration: const InputDecoration(
                    labelText: 'Meeting link (Google Meet, Teams, Zoom)', hintText: 'https://meet.google.com/...'),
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
              if (error != null) Text(error!, style: const TextStyle(color: _bad)),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  icon: const Icon(Icons.event_available),
                  label: Text(state.user == null ? 'Sign in to schedule' : 'Schedule'),
                  onPressed: state.busy ? null : schedule,
                ),
              ),
              SizedBox(
                width: double.infinity,
                child: TextButton.icon(
                  icon: const Icon(Icons.copy),
                  label: const Text('Copy invite text'),
                  onPressed: () async {
                    await Clipboard.setData(ClipboardData(text: invite()));
                    if (ctx.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Invite copied')));
                    }
                  },
                ),
              ),
            ]),
          ),
        );
      },
    ),
  );
}
