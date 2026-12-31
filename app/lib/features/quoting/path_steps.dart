// One customer's path from quote to paid (docs/decisions/quote-to-paid.md): how much of their money is in, and the steps under each other. Only the step it is at stands open, as one question with one dark button; the others are a line, and open under the finger.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../slice_model.dart' show randFromMinor;

/// What is in of the whole, as a bar and in words.
class MoneyBar extends StatelessWidget {
  const MoneyBar({super.key, required this.inMinor, required this.allMinor});
  final int inMinor, allMinor;

  @override
  Widget build(BuildContext context) {
    final part = allMinor <= 0 ? 0.0 : (inMinor / allMinor).clamp(0.0, 1.0);
    return Semantics(
      label: '${randFromMinor(inMinor)} in, ${randFromMinor(allMinor - inMinor)} to come',
      excludeSemantics: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        ClipRRect(borderRadius: BorderRadius.circular(6), child: LinearProgressIndicator(value: part, minHeight: 12, color: OfficeColors.good, backgroundColor: OfficeColors.line)),
        const SizedBox(height: 7),
        Wrap(alignment: WrapAlignment.spaceBetween, spacing: 12, children: [
          Text(inMinor <= 0 ? 'Nothing in yet' : '${randFromMinor(inMinor)} in', key: const Key('yes-in'), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
          Text(inMinor >= allMinor ? 'All of it' : '${randFromMinor(allMinor - inMinor)} to come', key: const Key('yes-to-come'), style: const TextStyle(fontSize: 15, color: OfficeColors.quiet)),
        ]),
      ]),
    );
  }
}

class PathStep {
  const PathStep({required this.id, required this.name, required this.done, this.now = false, this.note = '', this.ask, this.why, this.child});
  final String id, name, note;
  final bool done, now;

  /// The question it asks when it is its turn, and why now.
  final String? ask, why;
  final Widget? child;
}

class PathSteps extends StatefulWidget {
  const PathSteps({super.key, required this.steps, required this.go});
  final List<PathStep> steps;

  /// The one button, at the end of the step it is about.
  final Widget go;

  @override
  State<PathSteps> createState() => _PathStepsState();
}

class _PathStepsState extends State<PathSteps> {
  final Set<String> _open = <String>{};

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final (i, s) in widget.steps.indexed) _step(s, i == 0, i == widget.steps.length - 1)]);

  Widget _step(PathStep s, bool first, bool last) {
    final open = s.now || (s.child != null && _open.contains(s.id));
    return Stack(children: [
      Positioned(left: 12, width: 2, top: first ? 22 : 0, bottom: last ? null : 0, height: last ? 22 : null, child: ColoredBox(color: s.done ? OfficeColors.good : OfficeColors.edge)),
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          width: 26,
          height: 26,
          margin: const EdgeInsets.only(top: 10),
          decoration: BoxDecoration(shape: BoxShape.circle, color: s.done ? OfficeColors.good : s.now ? OfficeColors.ink : OfficeColors.daylight, border: Border.all(width: 2, color: s.done ? OfficeColors.good : s.now ? OfficeColors.ink : OfficeColors.edge)),
          child: s.done ? const Icon(Icons.check, size: 16, color: Colors.white, semanticLabel: 'Done') : null,
        ),
        const SizedBox(width: 14),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (!s.now)
              InkWell(
                key: Key('step-${s.id}'),
                onTap: s.child == null ? null : () => setState(() => _open.remove(s.id) ? null : _open.add(s.id)),
                borderRadius: BorderRadius.circular(12),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 48),
                  child: Row(children: [
                    Expanded(child: Text(s.name, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w500, color: s.done ? OfficeColors.ink : OfficeColors.quiet))),
                    if (s.note.isNotEmpty) ConstrainedBox(constraints: const BoxConstraints(maxWidth: 170), child: Padding(padding: const EdgeInsets.only(left: 10), child: Text(s.note, key: Key('step-note-${s.id}'), textAlign: TextAlign.right, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)))),
                    if (s.child != null) Icon(open ? Icons.expand_less : Icons.expand_more, size: 20, color: OfficeColors.quiet),
                  ]),
                ),
              ),
            if (open)
              Container(
                key: s.now ? const Key('step-now') : null,
                margin: const EdgeInsets.only(top: 2, bottom: 12),
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
                decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(22), border: Border.all(color: OfficeColors.line)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  if (s.now && s.ask != null) Text(s.ask!, key: const Key('step-ask'), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w600, height: 1.25)),
                  if (s.now && s.why != null) Padding(padding: const EdgeInsets.only(top: 3), child: Text(s.why!, key: const Key('step-why'), style: const TextStyle(fontSize: 15, color: OfficeColors.quiet, height: 1.35))),
                  if (s.child != null) ...[if (s.now) const SizedBox(height: 10), s.child!],
                  if (s.now) Padding(padding: const EdgeInsets.only(top: 14), child: widget.go),
                ]),
              ),
          ]),
        ),
      ]),
    ]);
  }
}
