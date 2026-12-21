import 'package:flutter/material.dart';

import '../data/cities.dart';
import '../engine/engine.dart';
import '../state/app_state.dart';

String _fmt(int m) => '${(m ~/ 60).toString().padLeft(2, '0')}:${(m % 60).toString().padLeft(2, '0')}';

/// Edit one team member in a bottom sheet. Changes apply on "Save".
void showMemberSheet(BuildContext context, AppState state, int index) {
  final src = state.members[index];
  final draft = Member.fromJson(src.toJson()); // work on a copy
  final nameCtl = TextEditingController(text: draft.name);
  final emailCtl = TextEditingController(text: draft.email ?? '');

  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setLocal) {
        Future<void> pickTime(bool isStart) async {
          final cur = isStart ? draft.start : draft.end;
          final t = await showTimePicker(context: ctx, initialTime: TimeOfDay(hour: cur ~/ 60, minute: cur % 60));
          if (t == null) return;
          setLocal(() {
            if (isStart) {
              draft.start = t.hour * 60 + t.minute;
            } else {
              draft.end = t.hour * 60 + t.minute;
            }
          });
        }

        return Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.of(ctx).viewInsets.bottom),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              TextField(
                controller: nameCtl,
                maxLength: 40,
                decoration: const InputDecoration(labelText: 'Name'),
              ),
              TextField(
                controller: emailCtl,
                keyboardType: TextInputType.emailAddress,
                maxLength: 190,
                decoration: const InputDecoration(labelText: 'Email (optional, for invites)'),
              ),
              DropdownButtonFormField<String>(
                initialValue: draft.city,
                isExpanded: true,
                menuMaxHeight: 420,
                decoration: const InputDecoration(labelText: 'City'),
                items: [for (final c in cities) DropdownMenuItem(value: c.id, child: Text(c.id))],
                onChanged: (v) => setLocal(() {
                  final fresh = Member.forCity(draft.name, v!);
                  draft
                    ..city = fresh.city
                    ..method = fresh.method
                    ..madhab = fresh.madhab
                    ..weekend = fresh.weekend;
                }),
              ),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: OutlinedButton(onPressed: () => pickTime(true), child: Text('Starts ${_fmt(draft.start)}'))),
                const SizedBox(width: 8),
                Expanded(child: OutlinedButton(onPressed: () => pickTime(false), child: Text('Ends ${_fmt(draft.end)}'))),
              ]),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Prays (block prayer times)'),
                value: draft.prays,
                onChanged: (v) => setLocal(() => draft.prays = v),
              ),
              if (draft.prays) ...[
                DropdownButtonFormField<String>(
                  initialValue: draft.method,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Calculation method'),
                  items: [for (final e in methods.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
                  onChanged: (v) => setLocal(() => draft.method = v!),
                ),
                const SizedBox(height: 12),
                SegmentedButton<String>(
                  segments: const [
                    ButtonSegment(value: 'Shafi', label: Text('Asr: Standard')),
                    ButtonSegment(value: 'Hanafi', label: Text('Asr: Hanafi')),
                  ],
                  selected: {draft.madhab},
                  onSelectionChanged: (s) => setLocal(() => draft.madhab = s.first),
                ),
              ],
              const SizedBox(height: 12),
              const Text('Weekend', style: TextStyle(color: Colors.black54)),
              Wrap(spacing: 6, children: [
                for (final d in kDays)
                  FilterChip(
                    label: Text(d),
                    selected: draft.weekend.contains(d),
                    onSelected: (on) => setLocal(() {
                      if (on) {
                        draft.weekend.add(d);
                      } else {
                        draft.weekend.remove(d);
                      }
                    }),
                  ),
              ]),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: draft.end <= draft.start
                      ? null
                      : () {
                          draft.name = nameCtl.text.trim().isEmpty ? 'Person' : nameCtl.text.trim();
                          final email = emailCtl.text.trim();
                          draft.email = email.contains('@') ? email : null;
                          state.members[index] = draft;
                          state.changed();
                          Navigator.pop(ctx);
                        },
                  child: Text(draft.end <= draft.start ? 'End must be after start' : 'Save'),
                ),
              ),
            ]),
          ),
        );
      },
    ),
  );
}
