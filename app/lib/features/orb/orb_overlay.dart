// The small orb on every tagged inner page (docs/decisions/ui-target.md, "small orb"; app-architecture.md, "orb above navigator"). Tap it and a panel says what page the question is about. THIS IS THE STUB: no microphone and no engine yet, so the panel says so plainly and answers nothing. It exists to prove the placement, the page scope and the back behaviour before the voice and the answers are built on it.
import 'package:flutter/material.dart';

import '../../core/page_scope.dart';

const Color _orbRed = Color(0xFFC0452B);
const Color _ink = Color(0xFF2B2623);

/// The words for the scope line: "Asking about Invoice #1".
String askingAbout(PageInfo page) => 'Asking about ${page.label}';

/// Wraps the navigator. Put it in MaterialApp.builder: it owns the registry, so every page below can tag itself.
class OrbOverlay extends StatefulWidget {
  final Widget child;
  const OrbOverlay({super.key, required this.child});

  @override
  State<OrbOverlay> createState() => _OrbOverlayState();
}

class _OrbOverlayState extends State<OrbOverlay> {
  final PageScopeRegistry _registry = PageScopeRegistry();
  bool _open = false;

  @override
  void dispose() {
    _registry.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return PageScopeHost(
      registry: _registry,
      child: Stack(
        textDirection: TextDirection.ltr,
        children: [
          Positioned.fill(child: widget.child),
          ListenableBuilder(
            listenable: _registry,
            builder: (context, _) {
              final page = _registry.current;
              if (page == null) return const SizedBox.shrink();
              return _orb(page);
            },
          ),
        ],
      ),
    );
  }

  Widget _orb(PageInfo page) {
    return Positioned(
      right: 16,
      bottom: 16,
      child: Directionality(
        textDirection: TextDirection.ltr,
        child: Material(
          type: MaterialType.transparency,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              if (_open)
                Container(
                  key: const Key('orb-panel'),
                  width: 280,
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: const Color(0xFFFFFBF5), borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE4DACB))),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                    Text(askingAbout(page), key: const Key('orb-scope'), style: const TextStyle(color: _ink, fontWeight: FontWeight.w600)),
                    const SizedBox(height: 6),
                    const Text('Talking to the orb is not connected yet. Nothing is listened to and nothing is recorded.', key: Key('orb-stub-note'), style: TextStyle(color: Color(0xFF6B625B), fontSize: 13)),
                  ]),
                ),
              Semantics(
                button: true,
                label: _open ? 'Close the orb' : 'Ask about ${page.label}',
                child: GestureDetector(
                  key: const Key('orb-button'),
                  onTap: () => setState(() => _open = !_open),
                  child: Container(
                    width: 56,
                    height: 56,
                    decoration: const BoxDecoration(shape: BoxShape.circle, color: _orbRed, boxShadow: [BoxShadow(color: Color(0x55C0452B), blurRadius: 14)]),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
