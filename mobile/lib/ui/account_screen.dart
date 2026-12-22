import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:flutter/services.dart';

import '../engine/engine.dart';

import '../api/api_client.dart';
import '../state/app_state.dart';
import 'home_screen.dart' show openWeb;

/// Sign in / sign up when logged out; saved teams + account actions when logged in.
class AccountScreen extends StatelessWidget {
  final AppState state;
  /// When shown as a tab, called after a team is loaded (instead of closing the screen).
  final VoidCallback? onTeamLoaded;
  const AccountScreen({super.key, required this.state, this.onTeamLoaded});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) => Scaffold(
        appBar: AppBar(title: Text(state.user == null ? 'Sign in' : 'My account')),
        body: SafeArea(child: state.user == null ? _AuthForm(state: state) : _Account(state: state, onTeamLoaded: onTeamLoaded)),
      ),
    );
  }
}

void _snack(BuildContext context, Object msg) =>
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg.toString())));

class _AuthForm extends StatefulWidget {
  final AppState state;
  const _AuthForm({required this.state});
  @override
  State<_AuthForm> createState() => _AuthFormState();
}

class _AuthFormState extends State<_AuthForm> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _pass = TextEditingController();
  bool _signUp = false;
  bool _showPassword = false;

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    try {
      if (_signUp) {
        await widget.state.register(_name.text.trim(), _email.text.trim(), _pass.text);
      } else {
        await widget.state.login(_email.text.trim(), _pass.text);
      }
      _pass.clear();
    } catch (e) {
      if (mounted) _snack(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final busy = widget.state.busy;
    final hint = TextStyle(fontSize: 12, color: Theme.of(context).hintColor);
    return Form(
      key: _form,
      child: ListView(padding: const EdgeInsets.all(20), children: [
        const Text('Sign in to save your teams and sync them with the website and Claude.'),
        const SizedBox(height: 20),
        // Clerk (Google / GitHub / Microsoft / email) is the main sign-in, same as the website.
        FilledButton.icon(
          icon: const Icon(Icons.login),
          label: const Text('Continue with Google, GitHub or Microsoft'),
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          onPressed: busy
              ? null
              : () => launchUrl(
                    Uri.parse(kIsWeb ? '${AppState.webUrl}signin/?return=/' : AppState.socialSignInUrl),
                    mode: LaunchMode.externalApplication,
                  ),
        ),
        const SizedBox(height: 8),
        Text('Opens a secure sign-in page, then brings you back here.', textAlign: TextAlign.center, style: hint),
        const SizedBox(height: 8),
        if (!_showPassword)
          TextButton(
            onPressed: busy ? null : () => setState(() => _showPassword = true),
            child: const Text('Use email and password instead'),
          )
        else ...[
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 12),
            child: Row(children: [Expanded(child: Divider()), Padding(padding: EdgeInsets.symmetric(horizontal: 8), child: Text('or')), Expanded(child: Divider())]),
          ),
          if (_signUp)
            TextFormField(
              controller: _name,
              decoration: const InputDecoration(labelText: 'Name'),
              textInputAction: TextInputAction.next,
              validator: (v) => (v == null || v.trim().isEmpty) ? 'Enter your name' : null,
            ),
          TextFormField(
            controller: _email,
            decoration: const InputDecoration(labelText: 'Email'),
            keyboardType: TextInputType.emailAddress,
            autofillHints: const [AutofillHints.email],
            textInputAction: TextInputAction.next,
            validator: (v) => (v == null || !v.contains('@')) ? 'Enter a valid email' : null,
          ),
          TextFormField(
            controller: _pass,
            decoration: const InputDecoration(labelText: 'Password'),
            obscureText: true,
            autofillHints: [_signUp ? AutofillHints.newPassword : AutofillHints.password],
            onFieldSubmitted: (_) => _submit(),
            validator: (v) => (v == null || v.length < 8) ? 'At least 8 characters' : null,
          ),
          const SizedBox(height: 20),
          OutlinedButton(
            onPressed: busy ? null : _submit,
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
            child: busy
                ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : Text(_signUp ? 'Create account' : 'Sign in with password'),
          ),
          TextButton(
            onPressed: busy ? null : () => setState(() => _signUp = !_signUp),
            child: Text(_signUp ? 'I already have an account' : 'Create an account'),
          ),
        ],
        const SizedBox(height: 12),
        Text('By continuing you agree to the Terms and Privacy policy.', textAlign: TextAlign.center, style: hint),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          TextButton(onPressed: () => openWeb('/privacy/'), child: const Text('Privacy policy')),
          TextButton(onPressed: () => openWeb('/terms/'), child: const Text('Terms')),
        ]),
      ]),
    );
  }
}

class _Account extends StatelessWidget {
  final AppState state;
  final VoidCallback? onTeamLoaded;
  const _Account({required this.state, this.onTeamLoaded});

  Future<void> _rename(BuildContext context, RemoteTeam t) async {
    final ctl = TextEditingController(text: t.name);
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Rename team'),
        content: TextField(controller: ctl, maxLength: 80, autofocus: true),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, ctl.text.trim()), child: const Text('Save')),
        ],
      ),
    );
    if (name == null || name.isEmpty || name == t.name) return;
    try {
      await state.renameTeam(t, name);
    } catch (e) {
      if (context.mounted) _snack(context, e);
    }
  }

  Future<void> _delete(BuildContext context, RemoteTeam t) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Delete "${t.name}"?'),
        content: const Text('This removes the team from your account on all devices.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Delete')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await state.deleteTeam(t);
    } catch (e) {
      if (context.mounted) _snack(context, e);
    }
  }

  Future<void> _newTeam(BuildContext context) async {
    final ctl = TextEditingController(text: 'New team');
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New team'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          const Text('Copies the people currently on your planner.'),
          TextField(controller: ctl, maxLength: 80, autofocus: true),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, ctl.text.trim()), child: const Text('Create')),
        ],
      ),
    );
    if (name == null || name.isEmpty) return;
    try {
      await state.newTeam(name);
    } catch (e) {
      if (context.mounted) _snack(context, e);
    }
  }

  Future<void> _deleteAccount(BuildContext context) async {
    final ctl = TextEditingController();
    final pass = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete account?'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          const Text('This permanently deletes your account, teams and meetings.'),
          const SizedBox(height: 8),
          TextField(
            controller: ctl,
            obscureText: true,
            decoration: const InputDecoration(
              labelText: 'Password',
              helperText: 'Signed in with Google, GitHub or Microsoft? Type DELETE',
            ),
          ),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, ctl.text), child: const Text('Delete')),
        ],
      ),
    );
    if (pass == null || pass.isEmpty) return;
    try {
      await state.deleteAccount(pass);
    } catch (e) {
      if (context.mounted) _snack(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final u = state.user!;
    return RefreshIndicator(
      onRefresh: () async {
        try {
          await state.refreshUser();
          await state.refreshTeams();
          await state.refreshMeetings();
        } catch (e) {
          if (context.mounted) _snack(context, e);
        }
      },
      child: ListView(padding: const EdgeInsets.all(16), children: [
        ListTile(
          leading: const CircleAvatar(child: Icon(Icons.person)),
          title: Text(u.name),
          subtitle: Text(u.email),
        ),
        _ProCard(state: state),
        const SizedBox(height: 8),
        Text(state.syncNote.isEmpty ? 'Changes sync automatically.' : '${state.syncNote} · changes sync automatically',
            style: const TextStyle(color: Colors.black54)),
        const Padding(
          padding: EdgeInsets.only(top: 20, bottom: 6),
          child: Text('Upcoming meetings', style: TextStyle(fontWeight: FontWeight.w700)),
        ),
        if (state.meetings.isEmpty) const Text('None yet. Tap a time on the planner to schedule one.'),
        for (final m in state.meetings)
          Card(
            child: ListTile(
              title: Text(m.title),
              subtitle: Text(
                  '${zoned(m.startsAt.millisecondsSinceEpoch, state.viewTz).wd} '
                  '${zoned(m.startsAt.millisecondsSinceEpoch, state.viewTz).date} '
                  '${zoned(m.startsAt.millisecondsSinceEpoch, state.viewTz).hm} · ${m.length} min'
                  '${m.provider != null ? ' · ${m.provider}' : ''}${m.invitesSent ? ' · invites sent' : ''}'),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                if (m.link != null)
                  IconButton(
                    icon: const Icon(Icons.link),
                    tooltip: 'Copy link',
                    onPressed: () async {
                      await Clipboard.setData(ClipboardData(text: m.link!));
                      if (context.mounted) _snack(context, 'Link copied');
                    },
                  ),
                IconButton(
                  icon: const Icon(Icons.delete_outline),
                  onPressed: state.busy
                      ? null
                      : () async {
                          try {
                            await state.deleteMeeting(m);
                          } catch (e) {
                            if (context.mounted) _snack(context, e);
                          }
                        },
                ),
              ]),
            ),
          ),
        const Padding(
          padding: EdgeInsets.only(top: 20, bottom: 6),
          child: Text('Saved teams', style: TextStyle(fontWeight: FontWeight.w700)),
        ),
        OutlinedButton.icon(
          onPressed: state.busy ? null : () => _newTeam(context),
          icon: const Icon(Icons.add),
          label: const Text('New team'),
        ),
        if (state.teams.isEmpty) const Text('No saved teams yet. Pull down to refresh.'),
        for (final t in state.teams)
          Card(
            child: ListTile(
              title: Text(t.name),
              subtitle: Text('${(t.data['members'] as List).length} people'),
              leading: Icon(t.id == state.currentTeamId ? Icons.radio_button_checked : Icons.radio_button_off),
              onTap: () {
                state.loadTeam(t);
                if (onTeamLoaded != null) {
                  onTeamLoaded!();
                } else {
                  Navigator.pop(context);
                }
              },
              trailing: PopupMenuButton<String>(
                enabled: !state.busy,
                onSelected: (v) => v == 'rename' ? _rename(context, t) : _delete(context, t),
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'rename', child: Text('Rename')),
                  PopupMenuItem(value: 'delete', child: Text('Delete')),
                ],
              ),
            ),
          ),
        const SizedBox(height: 24),
        OutlinedButton(onPressed: state.busy ? null : state.logout, child: const Text('Sign out')),
        TextButton(
          onPressed: state.busy ? null : () => _deleteAccount(context),
          child: const Text('Delete account', style: TextStyle(color: Colors.red)),
        ),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          TextButton(onPressed: () => openWeb('/privacy/'), child: const Text('Privacy policy')),
          TextButton(onPressed: () => openWeb('/terms/'), child: const Text('Terms')),
        ]),
      ]),
    );
  }
}

/// SalahSlot Pro: upgrade (Kelviq hosted checkout in the browser) or manage billing.
class _ProCard extends StatelessWidget {
  final AppState state;
  const _ProCard({required this.state});

  Future<void> _open(BuildContext context, Future<String> Function() getUrl) async {
    try {
      final url = await getUrl();
      await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
      if (context.mounted) _snack(context, 'After paying, pull down here to refresh.');
    } catch (e) {
      if (context.mounted) _snack(context, e);
    }
  }

  Future<void> _upgrade(BuildContext context) async {
    final period = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('SalahSlot Pro', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            const Text('• 50 saved teams (free: 3)\n• 50 people per team (free: 8)\n• 30 AI "My day" overviews a day (free: 3)\n'
                '• Prayer blocking and Ramadan mode stay free'),
            const SizedBox(height: 16),
            if (state.user?.trialAvailable ?? false) ...[
              FilledButton(
                onPressed: () => Navigator.pop(ctx, 'trial'),
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(54)),
                child: const Text('Start your free month · no card'),
              ),
              const SizedBox(height: 8),
              const Center(child: Text('or subscribe now')),
              const SizedBox(height: 8),
            ],
            FilledButton.tonal(
              onPressed: () => Navigator.pop(ctx, 'yearly'),
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
              child: const Text(r'$29 per year · save 20%'),
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: () => Navigator.pop(ctx, 'monthly'),
              style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)),
              child: const Text(r'$3 per month'),
            ),
            const SizedBox(height: 8),
            Text('Secure checkout by Kelviq. Cancel anytime. Taxes may apply.',
                style: TextStyle(fontSize: 12, color: Theme.of(ctx).hintColor)),
          ]),
        ),
      ),
    );
    if (period == 'trial') {
      try {
        await state.api.startTrial();
        await state.refreshUser();
        if (context.mounted) _snack(context, 'Pro is on, free for 30 days. No card needed.');
      } catch (e) {
        if (context.mounted) _snack(context, e);
      }
      return;
    }
    if (period != null && context.mounted) await _open(context, () => state.api.checkoutUrl(period));
  }

  @override
  Widget build(BuildContext context) {
    final u = state.user;
    final pro = u?.isPro ?? false;
    final trial = u?.trial ?? false;
    final daysLeft = trial && u?.planEndsAt != null ? u!.planEndsAt!.difference(DateTime.now()).inDays + 1 : 0;
    if (trial) {
      return Card(
        child: ListTile(
          leading: Icon(Icons.workspace_premium, color: Theme.of(context).colorScheme.primary),
          title: Text('Pro trial · $daysLeft days left'),
          subtitle: const Text('Subscribe anytime to keep Pro'),
          trailing: FilledButton(onPressed: () => _upgrade(context), child: const Text('Subscribe')),
        ),
      );
    }
    return Card(
      child: ListTile(
        leading: Icon(pro ? Icons.workspace_premium : Icons.star_outline, color: Theme.of(context).colorScheme.primary),
        title: Text(pro ? 'SalahSlot Pro' : 'Free plan'),
        subtitle: Text(pro ? 'Thanks for supporting SalahSlot' : 'More teams, people and AI overviews with Pro'),
        trailing: pro
            ? TextButton(onPressed: () => _open(context, state.api.billingPortalUrl), child: const Text('Manage'))
            : FilledButton(
                onPressed: () => _upgrade(context),
                child: Text((u?.trialAvailable ?? false) ? 'Try free' : 'Go Pro')),
      ),
    );
  }
}
