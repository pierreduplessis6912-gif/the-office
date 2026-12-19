// Home: the resting orb, five embers, and the way to everything else. Tap the orb and talk; or type instead. Nothing here is a list or a dashboard: a lit ember means something waits there, and that is all it says.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/ember.dart';
import '../../core/ui/orb_view.dart';
import 'embers.dart';

class HomeView extends StatefulWidget {
  const HomeView({super.key, required this.embers, required this.canSpeak, required this.onOrb, required this.onEmber, required this.onEverything, required this.onType, this.onCalendar, this.onCount, this.onStock});
  final List<EmberCount> embers;
  final bool canSpeak;
  final VoidCallback onOrb;
  final void Function(EmberKind kind) onEmber;
  final VoidCallback onEverything;

  /// Opens the look-only calendar; null where the engine cannot say (the recorded demo), and the way in is then not shown.
  final VoidCallback? onCalendar, onCount, onStock;
  final void Function(String sentence) onType;

  @override
  State<HomeView> createState() => _HomeViewState();
}

class _HomeViewState extends State<HomeView> {
  final TextEditingController _text = TextEditingController();
  bool _typing = false;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _send(String s) {
    final said = s.trim();
    if (said.isEmpty) return;
    _text.clear();
    setState(() => _typing = false);
    widget.onType(said);
  }

  @override
  Widget build(BuildContext context) {
    final speak = widget.canSpeak && !_typing;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 24),
        child: Column(children: [
          const Spacer(flex: 3),
          OrbView(size: 220, onTap: widget.canSpeak ? widget.onOrb : () => setState(() => _typing = true)),
          const SizedBox(height: 22),
          Text(speak ? 'Tap and talk' : 'What would you like to know?', style: const TextStyle(fontSize: 15, color: OfficeColors.quiet)),
          const Spacer(flex: 2),
          if (_typing)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: TextField(
                controller: _text,
                autofocus: true,
                textInputAction: TextInputAction.send,
                onSubmitted: _send,
                decoration: InputDecoration(
                  hintText: 'Ask or tell the Office',
                  filled: true,
                  fillColor: OfficeColors.paper,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(24), borderSide: const BorderSide(color: OfficeColors.line)),
                  suffixIcon: IconButton(tooltip: 'Send', icon: const Icon(Icons.arrow_upward), onPressed: () => _send(_text.text)),
                ),
              ),
            ),
          Row(children: [
            for (final e in widget.embers) Expanded(child: Center(child: Ember(label: e.label, count: e.count, onTap: () => widget.onEmber(e.kind)))),
          ]),
          const SizedBox(height: 8),
          Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, children: [
            if (widget.canSpeak) TextButton(onPressed: () => setState(() => _typing = !_typing), child: Text(_typing ? 'Talk instead' : 'Type instead', style: const TextStyle(color: OfficeColors.quiet))),
            if (widget.onCalendar != null) TextButton(onPressed: widget.onCalendar, child: const Text('Calendar', style: TextStyle(color: OfficeColors.quiet))),
            if (widget.onStock != null) TextButton(onPressed: widget.onStock, child: const Text('Stock', style: TextStyle(color: OfficeColors.quiet))),
            if (widget.onCount != null) TextButton(onPressed: widget.onCount, child: const Text('Count', style: TextStyle(color: OfficeColors.quiet))),
            TextButton(onPressed: widget.onEverything, child: const Text('Everything  →', style: TextStyle(color: OfficeColors.orb, fontWeight: FontWeight.w600))),
          ]),
        ]),
      ),
    );
  }
}
