// The look of the engine app, set once (docs/decisions/ui-target.md, "the look"): warm daylight, not the dark screen, and calm: near-black for what is tapped, red for the orb alone, amber for what waits, green for what is done (Pierre, 2026-12-31). The type is DM Sans for words and Fraunces for the big figures; both fonts are bundled (assets/fonts, variable files); the fallbacks only cover a font that fails to load. Screens take these from the theme and from [OfficeColors]; they do not carry their own.
import 'package:flutter/material.dart';

class OfficeColors {
  static const Color daylight = Color(0xFFFBF9F5);
  static const Color paper = Color(0xFFFFFFFF);
  static const Color ink = Color(0xFF231F1C);
  static const Color quiet = Color(0xFF6B625B);
  static const Color line = Color(0xFFE8E1D6);

  /// The orb and nothing else (Pierre, 2026-12-31: he wants it calm, and red to mean one thing).
  static const Color orb = Color(0xFFC0452B);
  static const Color ember = Color(0xFFD9892B);

  /// Something to tap: the one filled button, links, small icons.
  static const Color act = ink;

  /// Waiting, late, less than nothing, or something that went wrong: words, and the light ground behind them.
  static const Color care = Color(0xFF8A4B08);
  static const Color careLight = Color(0xFFFBE3B8);

  /// Done, on track, what is kept.
  static const Color good = Color(0xFF2F6B46);

  /// What is chosen, and the quieter button.
  static const Color chosen = Color(0xFFF0EBE2);
  static const Color edge = Color(0xFFCFC5B6);
}

const List<String> _sansFallback = <String>['DM Sans', 'Roboto', 'Helvetica', 'Arial'];
const List<String> _serifFallback = <String>['Fraunces', 'Georgia', 'Times New Roman', 'serif'];

/// The big figure style: a serif at size, for money and percentages.
TextStyle officeFigure({double size = 30, Color color = OfficeColors.ink}) => TextStyle(fontFamily: 'Fraunces', fontFamilyFallback: _serifFallback, fontSize: size, fontWeight: FontWeight.w500, fontVariations: const <FontVariation>[FontVariation('wght', 500)], color: color, height: 1.1);

ThemeData officeTheme() {
  final base = ThemeData(useMaterial3: true, brightness: Brightness.light, fontFamily: 'DM Sans', fontFamilyFallback: _sansFallback);
  return base.copyWith(
    scaffoldBackgroundColor: OfficeColors.daylight,
    colorScheme: base.colorScheme.copyWith(
      primary: OfficeColors.act,
      onPrimary: Colors.white,
      primaryContainer: OfficeColors.chosen,
      onPrimaryContainer: OfficeColors.ink,
      secondary: OfficeColors.ember,
      secondaryContainer: OfficeColors.chosen,
      onSecondaryContainer: OfficeColors.ink,
      error: OfficeColors.care,
      surface: OfficeColors.paper,
      onSurface: OfficeColors.ink,
      onSurfaceVariant: OfficeColors.quiet,
      surfaceTint: Colors.transparent,
      surfaceContainerLowest: OfficeColors.paper,
      surfaceContainerLow: OfficeColors.paper,
      surfaceContainer: OfficeColors.paper,
      surfaceContainerHigh: OfficeColors.paper,
      surfaceContainerHighest: OfficeColors.line,
      outline: OfficeColors.edge,
      outlineVariant: OfficeColors.line,
    ),
    // one shape for everything that is chosen or tapped, and the warm colours of the rest instead of the framework's own lilac
    chipTheme: const ChipThemeData(
      backgroundColor: OfficeColors.paper,
      selectedColor: OfficeColors.chosen,
      showCheckmark: false,
      side: BorderSide(color: OfficeColors.line),
      shape: StadiumBorder(),
      labelStyle: TextStyle(fontFamily: 'DM Sans', fontSize: 14, color: OfficeColors.ink),
      iconTheme: IconThemeData(color: OfficeColors.act, size: 18),
      padding: EdgeInsets.symmetric(horizontal: 6, vertical: 8),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(foregroundColor: OfficeColors.act, backgroundColor: OfficeColors.paper, side: const BorderSide(color: OfficeColors.line), minimumSize: const Size(48, 48))),
    inputDecorationTheme: const InputDecorationTheme(enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: OfficeColors.edge)), labelStyle: TextStyle(color: OfficeColors.quiet), hintStyle: TextStyle(color: OfficeColors.quiet)),
    dialogTheme: const DialogThemeData(backgroundColor: OfficeColors.paper),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: OfficeColors.ink),
    appBarTheme: const AppBarTheme(backgroundColor: OfficeColors.daylight, foregroundColor: OfficeColors.ink, elevation: 0, scrolledUnderElevation: 0, titleSpacing: 0, titleTextStyle: TextStyle(fontFamily: 'DM Sans', fontSize: 17, fontWeight: FontWeight.w600, color: OfficeColors.ink)),
    cardTheme: const CardThemeData(margin: EdgeInsets.symmetric(vertical: 5), color: OfficeColors.paper, elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(18)), side: BorderSide(color: OfficeColors.line))),
    textTheme: base.textTheme.apply(bodyColor: OfficeColors.ink, displayColor: OfficeColors.ink),
    dividerColor: OfficeColors.line,
  );
}
