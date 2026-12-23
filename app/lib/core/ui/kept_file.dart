// A kept photo or PDF, drawn (docs/decisions/papers.md): what it is goes by its own first bytes. A PDF is drawn page by page on the phone; nothing leaves it.
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:printing/printing.dart';

import '../office_theme.dart';

bool isPdf(List<int> b) => b.length > 4 && b[0] == 0x25 && b[1] == 0x50 && b[2] == 0x44 && b[3] == 0x46;

const int _mostPages = 30;

/// A PDF's pages as pictures; [first] draws only the first, small. Tests put their own here.
Future<List<Uint8List>> Function(Uint8List pdf, {required bool first}) pdfPictures = (pdf, {required bool first}) async {
  final out = <Uint8List>[];
  await for (final page in Printing.raster(pdf, pages: first ? const <int>[0] : null, dpi: first ? 96 : 150)) {
    out.add(await page.toPng());
    if (out.length >= _mostPages) break;
  }
  return out;
};

/// Draws the bytes [load] brings. [whole] shows every page and can be zoomed; otherwise only the first page is drawn, filling its space.
class KeptFile extends StatefulWidget {
  const KeptFile({super.key, required this.load, this.whole = false});
  final Future<List<int>?> Function() load;
  final bool whole;

  @override
  State<KeptFile> createState() => _KeptFileState();
}

class _KeptFileState extends State<KeptFile> {
  late final Future<List<Uint8List>> _pages = _read();
  bool _pdf = false;

  Future<List<Uint8List>> _read() async {
    try {
      final b = await widget.load();
      if (b == null || b.isEmpty) return const <Uint8List>[];
      final bytes = Uint8List.fromList(b);
      _pdf = isPdf(b);
      return _pdf ? await pdfPictures(bytes, first: !widget.whole) : <Uint8List>[bytes];
    } catch (_) {
      return const <Uint8List>[];
    }
  }

  Widget _missing() => ColoredBox(
        key: const Key('kept-missing'),
        color: OfficeColors.line,
        child: Center(child: Icon(_pdf ? Icons.picture_as_pdf_outlined : Icons.image_not_supported_outlined, color: OfficeColors.quiet)),
      );

  Widget _picture(Uint8List b) => Image.memory(b, fit: widget.whole ? BoxFit.contain : BoxFit.cover, alignment: Alignment.topCenter, errorBuilder: (_, __, ___) => _missing());

  @override
  Widget build(BuildContext context) => FutureBuilder<List<Uint8List>>(
        future: _pages,
        builder: (c, snap) {
          if (snap.connectionState != ConnectionState.done) return const ColoredBox(color: OfficeColors.line);
          final pages = snap.data ?? const <Uint8List>[];
          if (pages.isEmpty) return _missing();
          if (!widget.whole) return _picture(pages.first);
          return ListView(children: [
            for (final p in pages) Padding(padding: const EdgeInsets.only(bottom: 8), child: InteractiveViewer(maxScale: 6, child: _picture(p))),
          ]);
        },
      );
}
