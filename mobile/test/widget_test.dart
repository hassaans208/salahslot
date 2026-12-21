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
  });
}
