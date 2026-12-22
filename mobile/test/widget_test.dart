import 'package:flutter_test/flutter_test.dart';
import 'package:salahslot/main.dart';
import 'package:salahslot/state/app_state.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:timezone/data/latest.dart' as tzdata;

void main() {
  testWidgets('app starts and shows the planner', (tester) async {
    tzdata.initializeTimeZones();
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(SalahSlotApp(state: AppState()));
    expect(find.text('SalahSlot'), findsOneWidget);
    expect(find.text('Meetings that never clash with prayer.'), findsOneWidget);
    expect(find.text('Planner'), findsOneWidget); // bottom navigation
    expect(find.text('Best times'), findsOneWidget);
  });

  testWidgets('share link round-trips a team', (tester) async {
    tzdata.initializeTimeZones();
    SharedPreferences.setMockInitialValues({});
    final a = AppState();
    a.members.first.email = 'me@example.com';
    final link = a.shareLink();
    expect(link, startsWith(AppState.webUrl));
    final b = AppState()..members = [];
    expect(b.importLink(link), isTrue);
    expect(b.members.length, a.members.length);
    expect(b.members.first.email, 'me@example.com');
    expect(b.importLink('https://example.com/#not-base64!'), isFalse);
  });
}
