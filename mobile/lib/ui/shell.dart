import 'package:flutter/material.dart';

import '../state/app_state.dart';
import 'account_screen.dart';
import 'home_screen.dart';
import 'my_day_screen.dart';

/// Bottom navigation: Planner · My day · Account.
class HomeShell extends StatefulWidget {
  final AppState state;
  const HomeShell({super.key, required this.state});
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int tab = 0;

  @override
  Widget build(BuildContext context) {
    final state = widget.state;
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) {
        final signedIn = state.user != null;
        final Widget body = switch (tab) {
          1 when signedIn => MyDayScreen(key: ValueKey('day-${state.date.toIso8601String().substring(0, 10)}'), state: state),
          1 => _SignInPrompt(onSignIn: () => setState(() => tab = 2)),
          2 => AccountScreen(state: state, onTeamLoaded: () => setState(() => tab = 0)),
          _ => HomeScreen(state: state),
        };
        return Scaffold(
          body: body,
          bottomNavigationBar: NavigationBar(
            selectedIndex: tab,
            onDestinationSelected: (i) => setState(() => tab = i),
            destinations: [
              const NavigationDestination(icon: Icon(Icons.schedule_outlined), selectedIcon: Icon(Icons.schedule), label: 'Planner'),
              const NavigationDestination(icon: Icon(Icons.today_outlined), selectedIcon: Icon(Icons.today), label: 'My day'),
              NavigationDestination(
                icon: Icon(signedIn ? Icons.account_circle_outlined : Icons.login),
                selectedIcon: const Icon(Icons.account_circle),
                label: signedIn ? 'Account' : 'Sign in',
              ),
            ],
          ),
        );
      },
    );
  }
}

class _SignInPrompt extends StatelessWidget {
  final VoidCallback onSignIn;
  const _SignInPrompt({required this.onSignIn});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('My day')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.auto_awesome, size: 48, color: Theme.of(context).colorScheme.primary),
              const SizedBox(height: 16),
              const Text('Your day at a glance', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              const Text(
                'Sign in to see your meetings, get an AI overview of your day and sync with Google Calendar.',
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 20),
              FilledButton(onPressed: onSignIn, child: const Text('Sign in or create account')),
            ]),
          ),
        ),
      );
}
