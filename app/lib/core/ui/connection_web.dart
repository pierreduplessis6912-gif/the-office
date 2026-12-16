// ConnectionWeb: people, jobs and suppliers drawn as dots on a ring with lines between those that are connected. Each dot is a real tap target. For a screen reader (or when the phone asks for accessible navigation) it becomes a plain list that says what each one is connected to, because lines in a picture are not readable aloud.
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../office_theme.dart';
import 'room_row.dart';

class WebNode {
  const WebNode(this.id, this.label);
  final String id;
  final String label;
}

class WebEdge {
  const WebEdge(this.a, this.b);
  final String a;
  final String b;
}

class ConnectionWeb extends StatelessWidget {
  const ConnectionWeb({super.key, required this.nodes, required this.edges, required this.onOpen, this.height = 300});
  final List<WebNode> nodes;
  final List<WebEdge> edges;
  final void Function(String id) onOpen;
  final double height;

  List<String> _linked(String id) {
    final names = {for (final n in nodes) n.id: n.label};
    return [for (final e in edges) if (e.a == id) names[e.b] ?? e.b else if (e.b == id) names[e.a] ?? e.a];
  }

  @override
  Widget build(BuildContext context) {
    if (nodes.isEmpty) return const Padding(padding: EdgeInsets.all(16), child: Text('No connections to show yet.', style: TextStyle(color: OfficeColors.quiet)));
    if (MediaQuery.accessibleNavigationOf(context)) {
      return Column(children: [for (final n in nodes) RoomRow(label: n.label, value: _linked(n.id).isEmpty ? 'no links' : 'linked to ${_linked(n.id).join(', ')}', onTap: () => onOpen(n.id))]);
    }
    return SizedBox(
      height: height,
      child: LayoutBuilder(builder: (context, box) {
        final c = Offset(box.maxWidth / 2, height / 2);
        final r = math.min(box.maxWidth, height) / 2 - 40;
        final at = <String, Offset>{
          for (var i = 0; i < nodes.length; i++) nodes[i].id: nodes.length == 1 ? c : c + Offset(r * math.cos(2 * math.pi * i / nodes.length - math.pi / 2), r * math.sin(2 * math.pi * i / nodes.length - math.pi / 2)),
        };
        return Stack(children: [
          Positioned.fill(child: CustomPaint(painter: WebPainter(edges, at))),
          for (final n in nodes)
            Positioned(
              left: at[n.id]!.dx - 40,
              top: at[n.id]!.dy - 24,
              width: 80,
              height: 48,
              child: Semantics(
                button: true,
                label: n.label,
                excludeSemantics: true,
                onTap: () => onOpen(n.id),
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => onOpen(n.id),
                  child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Container(width: 16, height: 16, decoration: BoxDecoration(color: OfficeColors.orb, shape: BoxShape.circle, border: Border.all(color: OfficeColors.paper, width: 2))),
                    const SizedBox(height: 2),
                    Text(n.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: OfficeColors.ink)),
                  ]),
                ),
              ),
            ),
        ]);
      }),
    );
  }
}

class WebPainter extends CustomPainter {
  WebPainter(this.edges, this.at);
  final List<WebEdge> edges;
  final Map<String, Offset> at;

  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()..color = OfficeColors.line..strokeWidth = 1.6;
    for (final e in edges) {
      final a = at[e.a];
      final b = at[e.b];
      if (a != null && b != null) canvas.drawLine(a, b, p);
    }
  }

  @override
  bool shouldRepaint(WebPainter old) => old.edges != edges || old.at != at;
}
