import 'package:flutter/material.dart';
import 'package:timezone/data/latest.dart' as tzdata;

import 'state/app_state.dart';
import 'ui/home_screen.dart';

const kBrand = Color(0xFF0F3D3E);
const kAccent = Color(0xFFC8963E);
const kBg = Color(0xFFF6F3EC);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  tzdata.initializeTimeZones(); // bundled IANA database, works offline
  final state = AppState();
  await state.load();
  state.refreshTeams().ignore(); // sync in background; offline is fine
  runApp(SalahSlotApp(state: state));
}

class SalahSlotApp extends StatelessWidget {
  final AppState state;
  const SalahSlotApp({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'SalahSlot',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(seedColor: kBrand, primary: kBrand, secondary: kAccent),
        scaffoldBackgroundColor: kBg,
      ),
      home: HomeScreen(state: state),
    );
  }
}
