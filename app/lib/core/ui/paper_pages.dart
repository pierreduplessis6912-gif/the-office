// The pages of one paper before it is sent (docs/decisions/papers.md): photograph the next page, take a bad one off, say something about it, and send them together as one paper.
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../../engine/assistant_panel.dart' show EngineCaptureFile;
import '../office_theme.dart';
import 'evidence_photos.dart';
import 'kept_file.dart';

const int mostPages = 10;

/// Chooses photos or PDFs already on the phone, in the order they are given; empty when the person cancels. Tests put their own here.
Future<List<EngineCaptureFile>> Function() pickPaperFiles = () async {
  final picked = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: const <String>['pdf', 'jpg', 'jpeg', 'png', 'webp'], allowMultiple: true, withData: true);
  return <EngineCaptureFile>[
    for (final f in picked?.files ?? const <PlatformFile>[])
      if (f.bytes != null) EngineCaptureFile(bytes: f.bytes!, filename: f.name, contentType: _typeOf(f.name)),
  ];
};
String _typeOf(String name) => switch (name.toLowerCase().split('.').last) { 'pdf' => 'application/pdf', 'png' => 'image/png', 'webp' => 'image/webp', _ => 'image/jpeg' };

class PaperPages {
  const PaperPages(this.pages, this.note);
  final List<EngineCaptureFile> pages;
  final String note;
}

/// Shows the pages so far and answers with what to send; null when the person leaves without sending.
Future<PaperPages?> showPaperPages(BuildContext context, List<EngineCaptureFile> start, {bool note = true}) => showModalBottomSheet<PaperPages>(
      context: context,
      isScrollControlled: true,
      backgroundColor: OfficeColors.daylight,
      builder: (_) => _PagesSheet(start: start, note: note),
    );

class _PagesSheet extends StatefulWidget {
  const _PagesSheet({required this.start, required this.note});
  final List<EngineCaptureFile> start;
  final bool note;

  @override
  State<_PagesSheet> createState() => _PagesSheetState();
}

class _PagesSheetState extends State<_PagesSheet> {
  late final List<EngineCaptureFile> _pages = widget.start.take(mostPages).toList();
  late bool _tooMany = widget.start.length > mostPages;
  final TextEditingController _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  void _add(List<EngineCaptureFile> more) {
    if (!mounted || more.isEmpty) return;
    setState(() {
      final room = mostPages - _pages.length;
      _tooMany = more.length > room;
      _pages.addAll(more.take(room));
    });
  }

  Future<void> _take() async {
    final f = await pickEvidence(true);
    if (f != null) _add(<EngineCaptureFile>[f]);
  }

  Widget _page(int i) => Stack(children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: SizedBox(width: 92, height: 120, child: KeptFile(key: ObjectKey(_pages[i]), load: () async => Uint8List.fromList(_pages[i].bytes))),
        ),
        Positioned(
          left: 6,
          bottom: 6,
          child: DecoratedBox(
            decoration: BoxDecoration(color: OfficeColors.daylight, borderRadius: BorderRadius.circular(8)),
            child: Padding(padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2), child: Text('${i + 1}', style: const TextStyle(fontSize: 13, color: OfficeColors.ink))),
          ),
        ),
        Positioned(
          right: 0,
          top: 0,
          child: IconButton.filledTonal(key: Key('page-remove-$i'), tooltip: 'Take page ${i + 1} off', iconSize: 16, visualDensity: VisualDensity.compact, onPressed: () => setState(() => _pages.removeAt(i)), icon: const Icon(Icons.close)),
        ),
      ]);

  @override
  Widget build(BuildContext context) {
    final room = _pages.length < mostPages;
    return SafeArea(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(_pages.length == 1 ? 'One page' : '${_pages.length} pages', style: const TextStyle(fontSize: 20, color: OfficeColors.ink)),
          const SizedBox(height: 4),
          const Text('Only the pages of one paper. Add the next page, or send it.', style: TextStyle(color: OfficeColors.quiet)),
          const SizedBox(height: 14),
          Wrap(spacing: 10, runSpacing: 10, children: [for (var i = 0; i < _pages.length; i++) _page(i)]),
          if (_tooMany) const Padding(padding: EdgeInsets.only(top: 8), child: Text('A paper can have ten pages at most, so the rest were left out.', key: Key('pages-too-many'), style: TextStyle(color: OfficeColors.care))),
          const SizedBox(height: 10),
          if (room)
            Wrap(spacing: 8, children: [
              OutlinedButton.icon(key: const Key('page-take'), onPressed: _take, icon: const Icon(Icons.photo_camera_outlined), label: const Text('Next page')),
              TextButton(key: const Key('page-choose'), onPressed: () async => _add(await pickPaperFiles()), child: const Text('Choose one')),
            ]),
          if (widget.note) TextField(key: const Key('pages-note'), controller: _note, maxLength: 300, minLines: 1, maxLines: 3, decoration: const InputDecoration(labelText: 'Anything to add? (optional)', counterText: '')),
          const SizedBox(height: 14),
          SizedBox(
            width: double.infinity,
            child: FilledButton(key: const Key('pages-send'), onPressed: _pages.isEmpty ? null : () => Navigator.of(context).pop(PaperPages(List<EngineCaptureFile>.of(_pages), _note.text.trim())), child: Text(_pages.length > 1 ? 'Read these ${_pages.length} pages' : 'Read this paper')),
          ),
        ]),
      ),
    );
  }
}
