import 'package:flutter/material.dart';

const kBrand = Color(0xFF0F3D3E);
const kBrandDark = Color(0xFF3FB6A8);
const kAccent = Color(0xFFC8963E);

ThemeData buildTheme(Brightness b) {
  final dark = b == Brightness.dark;
  final scheme = ColorScheme.fromSeed(
    seedColor: kBrand,
    brightness: b,
    primary: dark ? kBrandDark : kBrand,
    secondary: dark ? const Color(0xFFE0B25C) : kAccent,
    surface: dark ? const Color(0xFF152120) : Colors.white,
  );
  final line = dark ? const Color(0xFF24332F) : const Color(0xFFE4DED1);
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: dark ? const Color(0xFF0D1514) : const Color(0xFFF6F3EC),
    appBarTheme: const AppBarTheme(backgroundColor: Colors.transparent, scrolledUnderElevation: 0, centerTitle: false),
    cardTheme: CardThemeData(
      elevation: 0,
      color: scheme.surface,
      margin: const EdgeInsets.symmetric(vertical: 6),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: line)),
    ),
    dividerTheme: DividerThemeData(color: line),
    inputDecorationTheme: InputDecorationTheme(
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
      isDense: true,
    ),
    chipTheme: ChipThemeData(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999), side: BorderSide(color: line))),
  );
}

/// Status colours that work in light and dark mode.
class Palette {
  final Color okBg, ok, partBg, partInk, badBg, bad, muted, line, soft;
  const Palette({
    required this.okBg, required this.ok, required this.partBg, required this.partInk,
    required this.badBg, required this.bad, required this.muted, required this.line, required this.soft,
  });

  static const _light = Palette(
    okBg: Color(0xFFE3F4EA), ok: Color(0xFF1F8A5B), partBg: Color(0xFFF6ECD6), partInk: Color(0xFF7A5A1C),
    badBg: Color(0xFFF6E4E1), bad: Color(0xFF9A4A42), muted: Color(0xFF5D6866), line: Color(0xFFE4DED1), soft: Color(0xFFEFE9DC),
  );
  static const _dark = Palette(
    okBg: Color(0xFF12301F), ok: Color(0xFF5FD39A), partBg: Color(0xFF33280F), partInk: Color(0xFFE8C77C),
    badBg: Color(0xFF3A1C19), bad: Color(0xFFF09A90), muted: Color(0xFF94A3A0), line: Color(0xFF24332F), soft: Color(0xFF121D1C),
  );

  static Palette of(BuildContext context) => Theme.of(context).brightness == Brightness.dark ? _dark : _light;
}
