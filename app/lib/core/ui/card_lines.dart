// The lines of an approval card, with the ones that can be corrected in place (docs/decisions/approval-cards.md, section 7). A line with a pencil opens where it stands; Save sends what was typed and the engine answers with the whole card as
// it now is, totals included. The app reads nothing into what was typed and works nothing out. Nothing is approved by saving.
import 'package:flutter/material.dart';

import '../../data/approvable.dart';
import '../../data/held_card.dart';
import '../../data/papers.dart';
import '../../data/where_choice.dart';
import '../../engine/assistant_panel.dart' show EngineCaptureFile;
import '../office_theme.dart';
import 'drill_sheet.dart';
import 'evidence_photos.dart';
import 'paper_pages.dart' show mostPages;
import 'where.dart';

class CardLines extends StatefulWidget {
  const CardLines({super.key, required this.card, required this.approvable, required this.onCard, required this.onOpen, this.enabled = true});
  final HeldCard card;
  final Approvable approvable;

  /// The card after a correction.
  final ValueChanged<HeldCard> onCard;

  /// True while a line is open: what is half typed must not be approved around.
  final ValueChanged<bool> onOpen;
  final bool enabled;

  @override
  State<CardLines> createState() => _CardLinesState();
}

class _CardLinesState extends State<CardLines> {
  int? _open;
  Map<String, TextEditingController> _typed = <String, TextEditingController>{};

  /// The addresses among them, typed with streets and the map like everywhere else.
  Map<String, WhereChoice> _places = <String, WhereChoice>{};
  bool _saving = false;
  String? _problem;
  bool _sending = false;

  /// Whether what is being sent, or went wrong last, is a page of the paper rather than a photo beside it.
  bool _paging = false;
  String? _photoProblem;

  @override
  void dispose() {
    _drop(_typed, _places);
    super.dispose();
  }

  void _drop(Map<String, TextEditingController> old, Map<String, WhereChoice> places) {
    for (final c in old.values) {
      c.dispose();
    }
    for (final c in places.values) {
      c.dispose();
    }
  }

  void _show(int? index) {
    if (_saving) return;
    final old = _typed, places = _places;
    setState(() {
      _open = index;
      _problem = null;
      _typed = <String, TextEditingController>{
        if (index != null)
          for (final f in widget.card.lines[index].edit)
            if (!f.place) f.path: TextEditingController(text: f.value),
      };
      _places = <String, WhereChoice>{
        if (index != null)
          for (final f in widget.card.lines[index].edit)
            if (f.place) f.path: WhereChoice(address: f.value, pin: (f.pin ?? '').isEmpty ? null : f.pin, spot: f.pin != null),
      };
    });
    // the fields that showed the old ones are gone after this frame
    WidgetsBinding.instance.addPostFrameCallback((_) => _drop(old, places));
    widget.onOpen(index != null);
  }

  Future<void> _save(HeldLine line) async {
    if (_saving) return;
    final changes = <String, String>{
      for (final f in line.edit)
        if (!f.place && _typed[f.path]!.text.trim() != f.value) f.path: _typed[f.path]!.text.trim(),
    };
    for (final f in line.edit.where((f) => f.place)) {
      final c = _places[f.path]!, pin = c.pin ?? '', moved = c.address != f.value;
      if (c.problem != null) return setState(() => _problem = c.problem);
      if (moved) changes[f.path] = c.address;
      // a new address takes the old spot off, so one that is still meant is said again
      if (f.pin != null && (pin != f.pin || (moved && pin.isNotEmpty))) changes[f.spotPath] = pin;
    }
    if (changes.isEmpty) return _show(null);
    setState(() {
      _saving = true;
      _problem = null;
    });
    final out = await widget.approvable.edit(widget.card, changes);
    if (!mounted) return;
    setState(() {
      _saving = false;
      _problem = out.problem;
    });
    final now = out.card;
    if (now == null) return;
    _show(null);
    widget.onCard(now);
  }

  Future<void> _pick(CardField f) async {
    final now = DateTime.tryParse(_typed[f.path]!.text) ?? DateTime.now();
    final d = await showDatePicker(context: context, initialDate: now, firstDate: DateTime(now.year - 5), lastDate: DateTime(now.year + 5));
    if (d == null || !mounted) return;
    _typed[f.path]?.text = '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  /// Puts a photo on the card or takes one off. Approve waits for it, as for any other correction.
  Future<void> _photo(Future<CardEdit> Function() change, {bool page = false}) async {
    if (_sending || _saving) return;
    setState(() {
      _sending = true;
      _photoProblem = null;
      _paging = page;
    });
    widget.onOpen(true);
    final out = await change();
    if (!mounted) return;
    setState(() {
      _sending = false;
      _photoProblem = out.problem;
    });
    widget.onOpen(_open != null);
    final now = out.card;
    if (now != null) widget.onCard(now);
  }

  /// A page that was forgotten: photographed, read, and put on this paper.
  Future<void> _addPage() async {
    final file = await pickEvidence(true);
    if (file == null || !mounted) return;
    await _photo(() => widget.approvable.addPages(widget.card, <EngineCaptureFile>[file]), page: true);
  }

  Future<CardEdit> _add(EngineCaptureFile f, String? of) => widget.approvable.addPhoto(widget.card, f.bytes, filename: f.filename, contentType: f.contentType, of: of);

  /// More answers than fit as chips: a list that opens. (The small orb sits above the pages, where nothing can open: there they stay chips.)
  Widget _longChoice(CardField f) => Padding(
        padding: const EdgeInsets.only(top: 14),
        child: DropdownButtonFormField<String>(
          key: Key('edit-${f.path}'),
          isExpanded: true,
          value: f.options.any((o) => o.key == _typed[f.path]!.text) ? _typed[f.path]!.text : null,
          hint: const Text('Choose one'),
          decoration: InputDecoration(labelText: f.label, isDense: true),
          items: <DropdownMenuItem<String>>[
            for (final o in f.options) DropdownMenuItem<String>(value: o.key, child: Text(o.value, overflow: TextOverflow.ellipsis)),
          ],
          onChanged: _saving ? null : (v) => setState(() => _typed[f.path]!.text = v ?? _typed[f.path]!.text),
        ),
      );

  Widget _choice(CardField f) => Padding(
        padding: const EdgeInsets.only(top: 14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(f.label, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)),
          Wrap(spacing: 8, children: [
            for (final o in f.options)
              ChoiceChip(
                key: Key('edit-${f.path}-${o.key}'),
                label: Text(o.value),
                selected: _typed[f.path]!.text == o.key,
                onSelected: _saving ? null : (_) => setState(() => _typed[f.path]!.text = o.key),
              ),
          ]),
        ]),
      );

  Widget _field(CardField f) {
    if (f.kind == 'choice') return f.options.length > 6 && Navigator.maybeOf(context) != null ? _longChoice(f) : _choice(f);
    if (f.place) return Padding(padding: const EdgeInsets.only(top: 10), child: WhereField(fieldKey: Key('edit-${f.path}'), choice: _places[f.path]!, api: widget.approvable.api, label: f.label, enabled: !_saving));
    final number = f.kind == 'money' || f.kind == 'quantity' || f.kind == 'number';
    // the small orb sits above the pages, where there is nothing to open a calendar on: there the date is typed
    final calendar = f.kind == 'date' && Navigator.maybeOf(context) != null;
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: TextField(
        key: Key('edit-${f.path}'),
        controller: _typed[f.path],
        enabled: !_saving,
        keyboardType: number ? const TextInputType.numberWithOptions(decimal: true) : (f.kind == 'date' ? TextInputType.datetime : TextInputType.text),
        maxLines: f.kind == 'text' ? null : 1,
        decoration: InputDecoration(
          labelText: f.label,
          isDense: true,
          prefixText: f.kind == 'money' ? 'R ' : null,
          helperText: f.kind == 'date' ? 'Year-month-day' : null,
          suffixIcon: calendar ? IconButton(key: Key('edit-day-${f.path}'), tooltip: 'Pick a day', icon: const Icon(Icons.calendar_today_outlined, size: 20), onPressed: _saving ? null : () => _pick(f)) : null,
        ),
      ),
    );
  }

  Widget _editor(HeldLine line) => Container(
        padding: const EdgeInsets.only(top: 11, bottom: 6),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line, width: 0.8))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(line.label, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)),
          for (final f in line.edit) _field(f),
          if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('edit-problem'), style: const TextStyle(color: OfficeColors.care))),
          Row(children: [
            TextButton(key: const Key('edit-save'), onPressed: _saving ? null : () => _save(line), child: Text(_saving ? 'One moment…' : 'Save', style: const TextStyle(color: OfficeColors.act, fontWeight: FontWeight.w600))),
            TextButton(key: const Key('edit-cancel'), onPressed: _saving ? null : () => _show(null), child: const Text('Cancel', style: TextStyle(color: OfficeColors.quiet))),
          ]),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final can = widget.enabled && widget.approvable.canEdit(widget.card);
    final lines = widget.card.lines;
    final photos = widget.card.photos;
    final engine = widget.approvable.api;
    final paper = widget.card.paper;
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (paper != null && engine is HeldEdits) PaperPicture(
          pages: widget.card.pages.isEmpty ? <int>[paper] : widget.card.pages,
          engine: engine as HeldEdits,
          busy: _sending && _paging,
          problem: _paging ? _photoProblem : null,
          onAdd: can && _open == null && !_sending && engine is PapersApi && widget.card.pages.length < mostPages ? _addPage : null,
        ),
      for (final (i, said) in widget.card.said.indexed)
        Padding(padding: EdgeInsets.only(bottom: i == widget.card.said.length - 1 ? 14 : 4), child: Text(said, key: Key('said-$i'), style: TextStyle(fontSize: 14, height: 1.4, color: OfficeColors.ink, fontStyle: i == 0 ? FontStyle.italic : FontStyle.normal))),
      for (var i = 0; i < lines.length; i++)
        if (i == _open)
          _editor(lines[i])
        else if (can && lines[i].edit.isNotEmpty)
          Semantics(
            button: true,
            hint: 'Correct this',
            child: InkWell(
              key: Key('line-$i'),
              onTap: _sending ? null : () => _show(i),
              child: Row(children: [
                Expanded(child: Ruled(lines[i].label, lines[i].value, strong: lines[i].label == 'Total')),
                const Padding(padding: EdgeInsets.only(left: 8), child: Icon(Icons.edit_outlined, size: 16, color: OfficeColors.quiet)),
              ]),
            ),
          )
        else
          Ruled(lines[i].label, lines[i].value, strong: lines[i].label == 'Total'),
      if (photos != null && engine is HeldEdits)
        EvidencePhotos(
          photos: photos,
          engine: engine as HeldEdits,
          busy: _sending && !_paging,
          problem: _paging ? null : _photoProblem,
          labels: widget.card.photoLabels,
          kinds: widget.card.photoKinds,
          onAdd: can && _open == null && widget.card.title != moneyIn ? (f, of) => _photo(() => _add(f, of)) : null,
          onRemove: can && _open == null && widget.card.title != moneyIn ? (id) => _photo(() => widget.approvable.edit(widget.card, <String, String>{'photos.remove': '$id'})) : null,
        ),
    ]);
  }
}
