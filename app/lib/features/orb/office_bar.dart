// The one bar, at the bottom of every page: Today, Rooms, the orb in the middle, Find and Type (Pierre, 2026-12-31: of the three drawings of Home, "C. feels right"). It is drawn once, above the navigator, and the pages end where it begins, so it never covers anything.
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../../core/office_theme.dart';
import '../../core/page_scope.dart';

const double officeBarHeight = 72, _orbSize = 64, _rises = 14;

class OfficeBar extends StatelessWidget {
  const OfficeBar({super.key, required this.at, required this.onToday, required this.onRooms, required this.onFind, required this.onType, required this.orb, this.waits = false});

  /// Which of them the page belongs to: today, rooms or find.
  final String at;
  final VoidCallback onToday, onRooms;
  final VoidCallback? onFind, onType;
  final Widget orb;

  /// A dialog is open: the bar is there, but nothing on it does anything.
  final bool waits;

  Widget _tab(String key, String label, IconData icon, VoidCallback? onTap) {
    final here = at == key, color = here ? OfficeColors.ink : OfficeColors.quiet;
    return Expanded(
      child: onTap == null
          ? const SizedBox()
          : A11yButton(
              label: label,
              selected: here,
              onTap: onTap,
              child: InkResponse(
                key: Key('bar-$key'),
                onTap: onTap,
                child: SizedBox(
                  height: officeBarHeight,
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Icon(icon, size: 24, color: color),
                    const SizedBox(height: 3),
                    FittedBox(fit: BoxFit.scaleDown, child: Text(label, maxLines: 1, style: TextStyle(fontSize: 13, color: color, fontWeight: here ? FontWeight.w600 : FontWeight.w400))),
                  ]),
                ),
              ),
            ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final under = MediaQuery.paddingOf(context).bottom;
    return IgnorePointer(
      ignoring: waits,
      child: Opacity(
        opacity: waits ? 0.45 : 1,
        child: Material(
          type: MaterialType.transparency,
          child: SizedBox(
            key: const Key('office-bar'),
            height: officeBarHeight + _rises + under,
            child: Stack(alignment: Alignment.topCenter, children: [
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: Container(
                  height: officeBarHeight + under,
                  padding: EdgeInsets.only(bottom: under, left: 6, right: 6),
                  decoration: const BoxDecoration(color: OfficeColors.paper, border: Border(top: BorderSide(color: OfficeColors.line))),
                  child: Row(children: [
                    _tab('today', 'Today', Icons.home_outlined, onToday),
                    _tab('rooms', 'Rooms', Icons.grid_view_outlined, onRooms),
                    const SizedBox(width: _orbSize + 12),
                    _tab('find', 'Find', Icons.search, onFind),
                    _tab('type', 'Type', Icons.keyboard_outlined, onType),
                  ]),
                ),
              ),
              Container(width: _orbSize + 8, height: _orbSize + 8, decoration: const BoxDecoration(color: OfficeColors.paper, shape: BoxShape.circle), alignment: Alignment.center, child: orb),
            ]),
          ),
        ),
      ),
    );
  }
}

/// The orb as it stands on the bar and in the corner: the only red thing on a page, with a microphone on it.
class OrbDisc extends StatelessWidget {
  const OrbDisc({super.key, this.size = _orbSize, this.listening = false, this.glow = false});
  final double size;
  final bool listening, glow;

  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: const RadialGradient(center: Alignment(-0.35, -0.4), radius: 0.95, colors: [Color(0xFFD9583B), OfficeColors.orb, Color(0xFFA93A22)], stops: [0, 0.5, 1]),
          border: listening ? Border.all(color: OfficeColors.paper, width: 4) : null,
          boxShadow: <BoxShadow>[BoxShadow(color: Color(glow || listening ? 0xAAC0452B : 0x40C0452B), blurRadius: (glow || listening) && !reducedMotion(context) ? 26 : 12, offset: const Offset(0, 3))],
        ),
        child: Icon(Icons.mic_none, color: OfficeColors.paper, size: size * 0.42),
      );
}

/// The pages end where the bar begins. The tree keeps its shape whether the bar is there or not, so nothing on a page is lost when it comes or goes.
class AboveBar extends StatelessWidget {
  const AboveBar({super.key, required this.pages, required this.shown, required this.child});
  final PageScopeRegistry pages;
  final bool Function() shown;
  final Widget child;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: pages,
        child: child,
        builder: (context, child) {
          final all = MediaQuery.of(context), bar = shown();
          return Padding(
            padding: EdgeInsets.only(bottom: bar ? officeBarHeight + all.padding.bottom : 0),
            child: MediaQuery(data: bar ? all.removePadding(removeBottom: true).removeViewPadding(removeBottom: true) : all, child: child!),
          );
        },
      );
}

/// The one unprompted line: what the orb noticed, with its evidence, and a way to say not now. Dismissing twice stops that kind until the owner asks for it.
class EmberLine extends StatelessWidget {
  const EmberLine({super.key, required this.evidence, required this.onDismiss});
  final String evidence;
  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Text(evidence, key: const Key('orb-ember-line'), style: const TextStyle(color: OfficeColors.ink, fontSize: 13))),
          TextButton(key: const Key('orb-ember-dismiss'), onPressed: onDismiss, child: const Text('Not now')),
        ]),
      );
}
