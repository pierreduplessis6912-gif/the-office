// What is wrong (docs/decisions/reliability.md, "A fault, reported by a person"): the picture of the page, where the spot can be circled with a finger, a few words, typed or said, and send. The person sees everything that goes.
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/ui/crumb.dart';
import '../../data/fault_report.dart';
import '../../data/share_picture.dart';
import '../../data/speech_input.dart';

class FaultPage extends StatefulWidget {
  const FaultPage({super.key, required this.api, required this.facts, this.page, this.picture, this.speech, this.sharer = sharePicture});
  final FaultsApi api;
  final String? page;
  final Map<String, Object?> facts;
  final Uint8List? picture;
  final SpeechInput? speech;
  final PictureSharer sharer;

  @override
  State<FaultPage> createState() => _FaultPageState();
}

class _Lines extends CustomPainter {
  _Lines(this.lines, this.count);
  final List<List<Offset>> lines;
  final int count;

  @override
  void paint(Canvas canvas, Size size) {
    final pen = Paint()..color = OfficeColors.orb..strokeWidth = 5..style = PaintingStyle.stroke..strokeCap = StrokeCap.round..strokeJoin = StrokeJoin.round;
    for (final l in lines) {
      final p = Path()..addPolygon(l, false);
      canvas.drawPath(p, pen);
    }
  }

  @override
  bool shouldRepaint(_Lines old) => old.count != count;
}

class _FaultPageState extends State<FaultPage> {
  final TextEditingController _words = TextEditingController();
  final GlobalKey _drawn = GlobalKey();
  final List<List<Offset>> _lines = <List<Offset>>[];
  int _points = 0;
  bool _busy = false, _listening = false, _sent = false;
  String? _problem;
  Uint8List? _goes;

  @override
  void dispose() {
    _words.dispose();
    super.dispose();
  }

  Future<void> _say() async {
    final mic = widget.speech;
    if (mic == null) return;
    if (_listening) return mic.stop();
    setState(() => _listening = true);
    String? heard;
    try {
      heard = await mic.listen();
    } catch (_) {}
    if (!mounted) return;
    setState(() {
      _listening = false;
      final w = heard?.trim() ?? '';
      if (w.isNotEmpty) _words.text = _words.text.trim().isEmpty ? w : '${_words.text.trim()} $w';
    });
  }

  Future<Uint8List?> _picture() async {
    if (widget.picture == null || _lines.isEmpty) return widget.picture;
    try {
      final image = await (_drawn.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2);
      final png = await image.toByteData(format: ui.ImageByteFormat.png);
      image.dispose();
      return png?.buffer.asUint8List() ?? widget.picture;
    } catch (_) {
      return widget.picture;
    }
  }

  Future<void> _send() async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    final picture = await _picture();
    String? why;
    try {
      final r = await widget.api.sendFault(<String, Object?>{'words': _words.text.trim(), ...widget.facts, if (picture != null) 'picture': base64Encode(picture)}), b = r.body;
      why = r.status == 200 ? null : b is Map && b['message'] is String ? b['message'] as String : 'That could not be sent. Try again.';
    } catch (_) {
      why = 'There was no answer. Your words are still here: try again when you have signal.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = why;
      _sent = why == null;
      _goes = picture;
    });
  }

  Future<void> _share() async {
    final said = SentFault(id: 0, on: '', words: _words.text.trim(), page: widget.page ?? '', state: 'new', picture: _goes != null, by: '', steps: <String>[...(widget.facts['steps'] as List? ?? const <Object?>[]).whereType<String>()], refused: <String>[...(widget.facts['refused'] as List? ?? const <Object?>[]).whereType<String>()]);
    if (!await widget.sharer(_goes!, said.told, 'the-office-fault.png') && mounted) setState(() => _problem = 'It could not be shared from here.');
  }

  static const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.4);

  Widget _shot(Uint8List png) => Column(children: [
        ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 330),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: RepaintBoundary(
              key: _drawn,
              child: GestureDetector(
                key: const Key('fault-draw'),
                onPanStart: _sent ? null : (d) => setState(() { _lines.add(<Offset>[d.localPosition]); _points++; }),
                onPanUpdate: _sent ? null : (d) => setState(() { _lines.last.add(d.localPosition); _points++; }),
                child: CustomPaint(foregroundPainter: _Lines(_lines, _points), child: Image.memory(png, fit: BoxFit.contain, semanticLabel: 'The page as you saw it')),
              ),
            ),
          ),
        ),
        if (_lines.isEmpty && !_sent) const Padding(padding: EdgeInsets.only(top: 8), child: Text('Circle the spot with your finger, if that helps.', style: _quiet)) else if (!_sent) TextButton(key: const Key('fault-undo'), onPressed: () => setState(() { _lines.clear(); _points++; }), child: const Text('Take the circle off')),
      ]);

  @override
  Widget build(BuildContext context) => PageTag(
        kind: 'business',
        id: null,
        label: 'a report of a fault',
        child: Scaffold(
          backgroundColor: OfficeColors.daylight,
          body: SafeArea(
            child: ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 16), children: [
              Crumb(path: const <String>['Back', 'Report a fault'], onBack: (_) => Navigator.of(context).maybePop()),
              const SizedBox(height: 8),
              Text(_sent ? 'Thank you, it is reported' : 'What is wrong here?', key: const Key('fault-title'), style: officeFigure(size: 27)),
              const SizedBox(height: 10),
              if (_sent) ...[
                const Text('You see how far it is under Settings, Reported faults.', style: _quiet),
                const SizedBox(height: 16),
                if (_goes != null) FilledButton(key: const Key('fault-share'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)), onPressed: _share, child: const Text('Share it too')),
                TextButton(key: const Key('fault-done'), onPressed: () => Navigator.of(context).maybePop(), child: const Text('Back to where I was')),
              ] else ...[
                TextField(
                  key: const Key('fault-words'),
                  controller: _words,
                  minLines: 2,
                  maxLines: 5,
                  maxLength: 1000,
                  textCapitalization: TextCapitalization.sentences,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(hintText: _listening ? 'Listening…' : 'The button does nothing', counterText: '', suffixIcon: widget.speech == null ? null : IconButton(key: const Key('fault-say'), tooltip: _listening ? 'That is all' : 'Say it', onPressed: _say, icon: Icon(_listening ? Icons.stop_circle_outlined : Icons.mic_none, color: OfficeColors.orb))),
                ),
                const SizedBox(height: 14),
                FilledButton(key: const Key('fault-send'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)), onPressed: _busy || _listening || (widget.picture == null && _words.text.trim().isEmpty) ? null : _send, child: Text(_busy ? 'One moment…' : 'Send it')),
              ],
              if (_problem != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_problem!, key: const Key('fault-problem'), style: const TextStyle(color: OfficeColors.care))),
              const SizedBox(height: 16),
              if (widget.picture case final Uint8List png) _shot(png),
              if (!_sent) Padding(padding: const EdgeInsets.only(top: 12), child: Text('${widget.picture == null ? '' : 'The picture goes with it, with the names and amounts on it. '}So do the page you were on, the pages before it and what the server last said. Only your business and whoever looks after The Office can see it.', style: _quiet)),
            ]),
          ),
        ),
      );
}
