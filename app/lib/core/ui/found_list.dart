// The one list of records (docs/decisions/finding.md): what it is and its number, who it is with, the date, the amount and where it stands. Every row opens its record. The list says when there is more and brings it; it never just stops.
import 'package:flutter/material.dart';

import '../../data/finder.dart';
import '../../slice_model.dart' show randFromMinor;
import '../office_theme.dart';
import '../records_changed.dart';

/// The page of one found record.
typedef FoundDoor = Widget Function(FoundRecord record);

const List<String> _months = <String>['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
String dayWords(String iso) {
  final d = DateTime.tryParse(iso);
  return d == null ? iso : '${d.day} ${_months[d.month - 1]} ${d.year}';
}

class FoundList extends StatefulWidget {
  const FoundList({super.key, required this.api, required this.door, this.text = '', this.kind, this.party, this.role, this.open = false, this.empty = 'Nothing yet.', this.header});
  final FinderApi api;
  final FoundDoor door;
  final String text;
  final String? kind;

  /// Only what belongs to this customer or supplier; and, with people, only customers or only suppliers.
  final int? party;
  final String? role;
  final bool open;

  /// What is said when there is nothing.
  final String empty;

  /// Drawn above the rows from the engine's own total, when it gave one.
  final Widget Function(int openMinor)? header;

  @override
  State<FoundList> createState() => _FoundListState();
}

class _FoundListState extends State<FoundList> with ReloadOnChange<FoundList> {
  List<FoundRecord> _rows = <FoundRecord>[];
  bool _more = false;
  bool _loading = true;
  bool _failed = false;
  int? _openMinor;

  /// Only the newest question's answer is shown: a slow answer to an earlier one is dropped.
  int _asked = 0;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void didUpdateWidget(FoundList old) {
    super.didUpdateWidget(old);
    if (old.text != widget.text || old.kind != widget.kind || old.party != widget.party || old.role != widget.role || old.open != widget.open) _read();
  }

  @override
  void reload() => _read();

  Future<void> _read({bool next = false}) async {
    final asked = ++_asked;
    setState(() {
      _loading = true;
      _failed = false;
    });
    FoundRecords? got;
    try {
      final r = await widget.api.find(text: widget.text, kind: widget.kind, party: widget.party, role: widget.role, open: widget.open, offset: next ? _rows.length : 0);
      got = parseFound(r.status, r.body);
    } catch (_) {
      got = null;
    }
    if (!mounted || asked != _asked) return;
    setState(() {
      _loading = false;
      _failed = got == null;
      if (got == null) return;
      _rows = next ? <FoundRecord>[..._rows, ...got.rows] : got.rows;
      _more = got.more;
      if (!next) _openMinor = got.openMinor;
    });
  }

  Future<void> _open(FoundRecord r) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => widget.door(r)));
  }

  static const TextStyle _quiet = TextStyle(fontSize: 13, color: OfficeColors.quiet);

  Widget _row(FoundRecord r) {
    final amount = r.amountMinor;
    final part = r.openMinor;
    final under = <String>[if (r.who.isNotEmpty) r.who, if (r.date.isNotEmpty) dayWords(r.date)].join(' · ');
    final state = part == null ? r.status : '${r.status}, ${randFromMinor(part)} left';
    final said = <String>[r.title, if (under.isNotEmpty) under, if (amount != null) randFromMinor(amount), if (state.isNotEmpty) state].join(', ');
    return Semantics(
      button: true,
      label: said,
      excludeSemantics: true,
      child: InkWell(
        key: Key('found-${r.kind}-${r.id}'),
        onTap: () => _open(r),
        child: Container(
          constraints: const BoxConstraints(minHeight: 56),
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(r.title, style: const TextStyle(fontSize: 16, color: OfficeColors.ink)),
                if (under.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 2), child: Text(under, style: _quiet)),
              ]),
            ),
            const SizedBox(width: 12),
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 150),
              child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                if (amount != null) Text(randFromMinor(amount), style: const TextStyle(fontSize: 16, color: OfficeColors.ink)),
                if (state.isNotEmpty) Text(state, textAlign: TextAlign.end, style: _quiet),
              ]),
            ),
          ]),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final header = widget.header;
    final total = _openMinor;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (header != null && total != null) header(total),
      for (final r in _rows) _row(r),
      if (_failed)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 14),
          child: Row(children: [
            const Expanded(child: Text('This could not be read.', key: Key('found-problem'), style: TextStyle(color: OfficeColors.quiet))),
            TextButton(key: const Key('found-retry'), onPressed: () => _read(next: _rows.isNotEmpty && _more), child: const Text('Try again')),
          ]),
        )
      else if (_loading)
        const Padding(padding: EdgeInsets.symmetric(vertical: 14), child: Text('One moment…', style: TextStyle(color: OfficeColors.quiet)))
      else if (_rows.isEmpty)
        Padding(padding: const EdgeInsets.symmetric(vertical: 14), child: Text(widget.empty, key: const Key('found-empty'), style: const TextStyle(color: OfficeColors.quiet, height: 1.4)))
      else if (_more)
        TextButton(key: const Key('found-more'), onPressed: () => _read(next: true), child: const Text('Show more')),
    ]);
  }
}
