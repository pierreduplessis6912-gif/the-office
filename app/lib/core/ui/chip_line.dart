// ChipLine: choices side by side on ONE line that slides, so they never push the list they belong to off the screen. The chosen one is always brought into sight; one that is cut off at the edge shows that there is more.
import 'package:flutter/material.dart';

class ChipLine extends StatefulWidget {
  const ChipLine({super.key, required this.chips, this.at = -1});
  final List<Widget> chips;

  /// Which one is chosen; below zero for none.
  final int at;

  @override
  State<ChipLine> createState() => _ChipLineState();
}

class _ChipLineState extends State<ChipLine> {
  final GlobalKey _chosen = GlobalKey();

  void _show() => WidgetsBinding.instance.addPostFrameCallback((_) {
        final c = _chosen.currentContext;
        if (mounted && c != null) Scrollable.ensureVisible(c, alignment: 0.5, duration: const Duration(milliseconds: 180));
      });

  @override
  void initState() {
    super.initState();
    if (widget.at > 0) _show();
  }

  @override
  void didUpdateWidget(ChipLine old) {
    super.didUpdateWidget(old);
    if (old.at != widget.at && widget.at >= 0) _show();
  }

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        clipBehavior: Clip.none,
        child: Row(children: [
          for (final (i, c) in widget.chips.indexed) Padding(padding: const EdgeInsets.only(right: 8), child: KeyedSubtree(key: i == widget.at ? _chosen : null, child: c)),
        ]),
      );
}
