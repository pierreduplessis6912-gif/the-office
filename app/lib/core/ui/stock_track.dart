// The one line material moves along (docs/decisions/stock-line.md), drawn the same way for the whole of stock, one job and one product: to order, on the way, here, on the job.
import 'package:flutter/material.dart';

import '../../data/stock_line.dart';
import '../office_theme.dart';

class StockTrack extends StatelessWidget {
  const StockTrack({super.key, required this.at, this.onTap, this.chosen});

  /// What stands at each stop: a count, or a short amount.
  final Map<Stage, String> at;
  final ValueChanged<Stage>? onTap;
  final Stage? chosen;

  Widget _stop(BuildContext context, Stage s) {
    final v = at[s] ?? '0', some = v != '0', on = chosen == s;
    final stop = Column(mainAxisSize: MainAxisSize.min, children: [
      IntrinsicWidth(child: Container(
        constraints: const BoxConstraints(minWidth: 46, minHeight: 46),
        padding: const EdgeInsets.symmetric(horizontal: 8),
        alignment: Alignment.center,
        decoration: BoxDecoration(color: on ? OfficeColors.orb : OfficeColors.paper, borderRadius: BorderRadius.circular(23), border: Border.all(width: 2, color: some || on ? OfficeColors.orb : OfficeColors.edge)),
        child: FittedBox(fit: BoxFit.scaleDown, child: Text(v, style: TextStyle(fontSize: 18, fontWeight: some ? FontWeight.w600 : FontWeight.w400, color: on ? OfficeColors.paper : some ? OfficeColors.ink : OfficeColors.quiet))),
      )),
      const SizedBox(height: 5),
      Text(stageWords[s]!, textAlign: TextAlign.center, style: TextStyle(fontSize: 13, height: 1.2, color: on ? OfficeColors.ink : OfficeColors.quiet, fontWeight: on ? FontWeight.w600 : null)),
    ]);
    return onTap == null ? stop : Semantics(button: true, selected: on, child: InkWell(key: Key('track-${s.name}'), borderRadius: BorderRadius.circular(16), onTap: () => onTap!(s), child: stop));
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Stack(children: [
          Positioned(left: 0, right: 0, top: 22, child: LayoutBuilder(builder: (_, c) => Padding(padding: EdgeInsets.symmetric(horizontal: c.maxWidth / 8), child: Container(height: 3, color: OfficeColors.edge)))),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [for (final s in Stage.values) Expanded(child: _stop(context, s))]),
        ]),
      );
}

/// The same line in small, under a job in a list: green as far as all of it has come, red where only some has.
class StockSteps extends StatelessWidget {
  const StockSteps(this.lines, {super.key});
  final List<LineOf> lines;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
        child: Row(children: [
          for (final s in Stage.values)
            Builder(builder: (_) {
              final n = lines.where((l) => l.stage.index >= s.index).length, full = n == lines.length && n > 0;
              return Container(width: 40, height: 6, margin: const EdgeInsets.only(right: 4, top: 6), decoration: BoxDecoration(color: OfficeColors.line, borderRadius: BorderRadius.circular(3)), alignment: Alignment.centerLeft, child: FractionallySizedBox(widthFactor: full ? 1 : n > 0 ? 0.5 : 0, child: Container(decoration: BoxDecoration(color: full ? const Color(0xFF2F6B46) : OfficeColors.orb, borderRadius: BorderRadius.circular(3)))));
            }),
        ]),
      );
}

/// How much, with a tap less or more.
class AmountStep extends StatelessWidget {
  const AmountStep({super.key, required this.id, required this.words, required this.said, this.onLess, this.onMore});
  final String id, words, said;
  final VoidCallback? onLess, onMore;

  Widget _tap(String key, String tip, IconData icon, VoidCallback? go) => IconButton.outlined(key: Key('$key-$id'), tooltip: tip, onPressed: go, constraints: const BoxConstraints(minWidth: 44, minHeight: 44), icon: Icon(icon, size: 20));

  @override
  Widget build(BuildContext context) => Row(children: [
        Expanded(child: Text(said, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
        _tap('less', 'Less', Icons.remove, onLess),
        ConstrainedBox(constraints: const BoxConstraints(minWidth: 84, maxWidth: 130), child: Text(words, key: Key('amount-$id'), textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w600))),
        _tap('more', 'More', Icons.add, onMore),
      ]);
}

/// The red button at the foot of a page, with the orb's own place beside it.
class NextButton extends StatelessWidget {
  const NextButton({super.key, required this.words, required this.onTap, this.above});
  final String words;
  final VoidCallback? onTap;
  final Widget? above;

  @override
  Widget build(BuildContext context) => Material(
        color: OfficeColors.paper,
        child: Container(
          decoration: const BoxDecoration(border: Border(top: BorderSide(color: OfficeColors.line))),
          padding: const EdgeInsets.fromLTRB(20, 10, 20, 16),
          child: SafeArea(
            top: false,
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (above != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: above),
              Padding(
                padding: const EdgeInsets.only(right: 68),
                child: FilledButton(
                  key: const Key('next-go'),
                  style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), padding: const EdgeInsets.symmetric(horizontal: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26))),
                  onPressed: onTap,
                  child: FittedBox(fit: BoxFit.scaleDown, child: Text(words, maxLines: 1, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
                ),
              ),
            ]),
          ),
        ),
      );
}
