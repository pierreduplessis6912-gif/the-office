// Importing a list of customers, suppliers or products (docs/decisions/engine-onboarding.md, O3b): paste the list or pick a file, see which column was taken for what and which rows will not be added and why, then propose the rows that will.
// The proposal is ONE held item the owner approves; nothing is recorded here. The rows proposed are exactly the rows shown.
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'dart:convert';

import '../../data/import_preview.dart';
import '../../engine/engine_api.dart';

class ImportPage extends StatefulWidget {
  const ImportPage({super.key, required this.api});
  final EngineApi api;

  @override
  State<ImportPage> createState() => _ImportPageState();
}

class _ImportPageState extends State<ImportPage> {
  static const List<(String, String, String?, String)> _kinds = <(String, String, String?, String)>[
    ('customers', 'parties', 'customer', 'parties.import'),
    ('suppliers', 'parties', 'supplier', 'parties.import'),
    ('products', 'items', null, 'items.import'),
  ];
  final TextEditingController _text = TextEditingController();
  int _kind = 0;
  bool _busy = false;
  ImportPreviewData? _preview;
  String? _said;
  String? _failed;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _choose() async {
    try {
      final r = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: const ['csv', 'txt', 'tsv'], withData: true);
      final bytes = r?.files.single.bytes;
      if (bytes == null) return;
      setState(() {
        _text.text = utf8.decode(bytes, allowMalformed: true);
        _preview = null;
        _said = null;
      });
    } catch (_) {
      setState(() => _failed = 'I could not open that file. You can paste the list instead.');
    }
  }

  Future<void> _check() async {
    final api = widget.api;
    if (_text.text.trim().isEmpty || _busy) return;
    if (api is! Importer) {
      setState(() => _failed = 'This screen cannot check lists here.');
      return;
    }
    setState(() {
      _busy = true;
      _failed = null;
      _said = null;
    });
    ImportPreviewData? p;
    try {
      final k = _kinds[_kind];
      final r = await (api as Importer).previewImport(k.$2, k.$3, _text.text);
      p = parseImportPreview(r.status, r.body);
    } catch (_) {
      p = null;
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _preview = p;
      if (p == null) _failed = 'I could not read that list. Nothing was changed.';
    });
  }

  Future<void> _propose() async {
    final p = _preview;
    if (p == null || p.accepted == 0 || _busy) return;
    final k = _kinds[_kind];
    setState(() => _busy = true);
    String said;
    try {
      final payload = <String, Object?>{if (k.$3 != null) 'role': k.$3, 'rows': p.acceptedRows};
      final r = await widget.api.propose(k.$4, payload, 'Import of ${p.accepted} ${k.$1} (from the app)');
      final b = r.body;
      said = r.status == 200 && b is Map && b['status'] == 'held'
          ? 'Waiting for your approval: add ${p.accepted} ${k.$1}. Nothing is recorded until you approve it.'
          : (b is Map && b['message'] is String ? b['message'] as String : 'That could not be proposed. Nothing was changed.');
    } catch (_) {
      said = 'That could not be proposed. Nothing was changed.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _said = said;
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = _preview;
    return ListView(padding: const EdgeInsets.all(12), children: [
      const Text('Add a list', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
      const Padding(padding: EdgeInsets.only(top: 4, bottom: 8), child: Text('Paste a list with the column names on the first line, or choose a file. I will show what I understood before anything is proposed.')),
      Wrap(spacing: 8, children: [
        for (var i = 0; i < _kinds.length; i++)
          ChoiceChip(key: Key('import-kind-$i'), label: Text(_kinds[i].$1), selected: _kind == i, onSelected: (_) => setState(() {
                _kind = i;
                _preview = null;
                _said = null;
              })),
      ]),
      TextField(key: const Key('import-text'), controller: _text, minLines: 4, maxLines: 10, decoration: const InputDecoration(hintText: 'Name, Phone, Email\nNaidoo Interiors, 0821234567, naidoo@example.com')),
      Row(children: [
        TextButton(key: const Key('import-file'), onPressed: _busy ? null : _choose, child: const Text('Choose a file')),
        const Spacer(),
        FilledButton(key: const Key('import-check'), onPressed: _busy ? null : _check, child: Text(_busy ? 'Working…' : 'Check the list')),
      ]),
      if (_failed != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_failed!, key: const Key('import-failed'))),
      if (p != null && p.problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(p.problem!, key: const Key('import-problem'))),
      if (p != null && p.problem == null) ...[
        const Padding(padding: EdgeInsets.only(top: 12), child: Text('What I understood', style: TextStyle(fontWeight: FontWeight.w600))),
        for (final c in p.columns) Text(c.field == null ? '${c.header}  →  not used' : '${c.header}  →  ${c.field}', key: Key('import-col-${c.header}')),
        Padding(padding: const EdgeInsets.only(top: 12), child: Text('${p.accepted} will be added, ${p.refused} will not.${p.truncated ? ' Only the first 200 lines were read.' : ''}', key: const Key('import-summary'), style: const TextStyle(fontWeight: FontWeight.w600))),
        for (final r in p.rows.where((r) => !r.ok)) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Line ${r.line}: ${r.reason ?? 'not added'}', key: Key('import-refused-${r.line}'))),
        for (final r in p.rows.where((r) => r.ok).take(5)) Padding(padding: const EdgeInsets.only(top: 2), child: Text('Line ${r.line}: ${r.name ?? ''}', style: const TextStyle(color: Color(0xFF8A8A90)))),
        if (p.accepted > 5) Text('and ${p.accepted - 5} more', style: const TextStyle(color: Color(0xFF8A8A90))),
        Padding(padding: const EdgeInsets.only(top: 8), child: FilledButton(key: const Key('import-propose'), onPressed: p.accepted == 0 || _busy ? null : _propose, child: Text('Propose these ${p.accepted} for approval'))),
      ],
      if (_said != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_said!, key: const Key('import-said'), style: const TextStyle(fontWeight: FontWeight.w600))),
    ]);
  }
}
