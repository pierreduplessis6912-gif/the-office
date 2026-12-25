// The look of the engine app, set once (docs/decisions/ui-target.md, "the look"): warm daylight, not the dark screen. Colours are from the prototype of record. The type is DM Sans for words and Fraunces for the big figures; both fonts are bundled (assets/fonts, variable files); the fallbacks only cover a font that fails to load. Screens take these from the theme and from [OfficeColors]; they do not carry their own.
import 'package:flutter/material.dart';

class OfficeColors {
  static const Color daylight = Color(0xFFF6F1E9);
  static const Color paper = Color(0xFFFFFBF5);
  static const Color ink = Color(0xFF2B2623);
  static const Color quiet = Color(0xFF6B625B);
  static const Color line = Color(0xFFE4DACB);
  static const Color orb = Color(0xFFC0452B);
  static const Color ember = Color(0xFFD9892B);

  /// What is chosen: the orb's colour, very light.
  static const Color chosen = Color(0xFFF7E0D6);
  static const Color edge = Color(0xFFCFC2B1);
}

const List<String> _sansFallback = <String>['DM Sans', 'Roboto', 'Helvetica', 'Arial'];
const List<String> _serifFallback = <String>['Fraunces', 'Georgia', 'Times New Roman', 'serif'];

/// The big figure style: a serif at size, for money and percentages.
TextStyle officeFigure({double size = 30, Color color = OfficeColors.ink}) => TextStyle(fontFamily: 'Fraunces', fontFamilyFallback: _serifFallback, fontSize: size, fontWeight: FontWeight.w600, fontVariations: const <FontVariation>[FontVariation('wght', 600)], color: color, height: 1.1);

ThemeData officeTheme() {
  final base = ThemeData(useMaterial3: true, brightness: Brightness.light, fontFamily: 'DM Sans', fontFamilyFallback: _sansFallback);
  return base.copyWith(
    scaffoldBackgroundColor: OfficeColors.daylight,
    colorScheme: base.colorScheme.copyWith(
      primary: OfficeColors.orb,
      onPrimary: Colors.white,
      primaryContainer: OfficeColors.chosen,
      onPrimaryContainer: OfficeColors.ink,
      secondary: OfficeColors.ember,
      secondaryContainer: OfficeColors.chosen,
      onSecondaryContainer: OfficeColors.ink,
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
      iconTheme: IconThemeData(color: OfficeColors.orb, size: 18),
      padding: EdgeInsets.symmetric(horizontal: 6, vertical: 8),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(foregroundColor: OfficeColors.orb, backgroundColor: OfficeColors.paper, side: const BorderSide(color: OfficeColors.line), minimumSize: const Size(48, 48))),
    inputDecorationTheme: const InputDecorationTheme(enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: OfficeColors.edge)), labelStyle: TextStyle(color: OfficeColors.quiet), hintStyle: TextStyle(color: OfficeColors.quiet)),
    dialogTheme: const DialogThemeData(backgroundColor: OfficeColors.paper),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: OfficeColors.ink),
    appBarTheme: const AppBarTheme(backgroundColor: OfficeColors.daylight, foregroundColor: OfficeColors.ink, elevation: 0, scrolledUnderElevation: 0, titleSpacing: 0, titleTextStyle: TextStyle(fontFamily: 'DM Sans', fontSize: 17, fontWeight: FontWeight.w600, color: OfficeColors.ink)),
    cardTheme: const CardThemeData(margin: EdgeInsets.symmetric(vertical: 5), color: OfficeColors.paper, elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(14)), side: BorderSide(color: OfficeColors.line))),
    textTheme: base.textTheme.apply(bodyColor: OfficeColors.ink, displayColor: OfficeColors.ink),
    dividerColor: OfficeColors.line,
  );
}
