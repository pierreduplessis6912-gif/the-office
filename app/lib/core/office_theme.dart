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
}

const List<String> _sansFallback = <String>['DM Sans', 'Roboto', 'Helvetica', 'Arial'];
const List<String> _serifFallback = <String>['Fraunces', 'Georgia', 'Times New Roman', 'serif'];

/// The big figure style: a serif at size, for money and percentages.
TextStyle officeFigure({double size = 30, Color color = OfficeColors.ink}) => TextStyle(fontFamily: 'Fraunces', fontFamilyFallback: _serifFallback, fontSize: size, fontWeight: FontWeight.w600, fontVariations: const <FontVariation>[FontVariation('wght', 600)], color: color, height: 1.1);

ThemeData officeTheme() {
  final base = ThemeData(useMaterial3: true, brightness: Brightness.light, fontFamily: 'DM Sans', fontFamilyFallback: _sansFallback);
  return base.copyWith(
    scaffoldBackgroundColor: OfficeColors.daylight,
    colorScheme: base.colorScheme.copyWith(primary: OfficeColors.orb, onPrimary: Colors.white, surface: OfficeColors.paper, onSurface: OfficeColors.ink, secondary: OfficeColors.ember),
    appBarTheme: const AppBarTheme(backgroundColor: OfficeColors.daylight, foregroundColor: OfficeColors.ink, elevation: 0, scrolledUnderElevation: 0),
    cardTheme: const CardThemeData(color: OfficeColors.paper, elevation: 0, shape: RoundedRectangleBorder(borderRadius: BorderRadius.all(Radius.circular(14)), side: BorderSide(color: OfficeColors.line))),
    textTheme: base.textTheme.apply(bodyColor: OfficeColors.ink, displayColor: OfficeColors.ink),
    dividerColor: OfficeColors.line,
  );
}
