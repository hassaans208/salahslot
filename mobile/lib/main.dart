import 'package:app_links/app_links.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:timezone/data/latest.dart' as tzdata;

import 'state/app_state.dart';
import 'ui/shell.dart';
import 'ui/theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  tzdata.initializeTimeZones(); // bundled IANA database, works offline
  final state = AppState();
  await state.load();
  state.refreshTeams().ignore(); // sync in background; offline is fine
  if (!kIsWeb) {
    // salahslot://auth?code=... after Google/GitHub/Microsoft sign-in on the website.
    // uriLinkStream also delivers the link that cold-started the app.
    AppLinks().uriLinkStream.listen((uri) {
      final code = uri.queryParameters['code'];
      if (uri.scheme == 'salahslot' && uri.host == 'auth' && code != null) {
        state.loginWithHandoff(code).catchError((_) {});
      }
    });
  }
  runApp(SalahSlotApp(state: state));
}

class SalahSlotApp extends StatelessWidget {
  final AppState state;
  const SalahSlotApp({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: state,
      builder: (context, _) => MaterialApp(
        title: 'SalahSlot',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(Brightness.light),
        darkTheme: buildTheme(Brightness.dark),
        themeMode: state.themeMode,
        home: HomeShell(state: state),
      ),
    );
  }
}
