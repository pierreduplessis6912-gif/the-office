// RoomPage: the one frame every room uses (docs/decisions/finding.md): the way back, the room's own few lists as chips, and the chosen list filling the rest. A list that shows only what still needs doing carries one more chip that brings the finished
// ones too, so nothing leaves the room by being finished. FoundScroll is that full list, with a box to narrow it when it can be long.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../data/finder.dart';
import '../office_theme.dart';
import '../page_scope.dart';
import 'chip_line.dart';
import 'crumb.dart';
import 'found_list.dart';

class RoomTab {
  const RoomTab(this.id, this.words, this.list, {this.all, this.allWords = 'Show finished ones too'});
  final String id;
  final String words;

  /// The list, filling the room below the chips; it scrolls itself.
  final WidgetBuilder list;

  /// The same list with everything that is finished, paid, lost or cancelled in it. Null when [list] already has everything.
  final WidgetBuilder? all;
  final String allWords;
}

class RoomPage extends StatefulWidget {
  const RoomPage({super.key, required this.name, required this.tabs, this.from = 'Everything', this.start});
  final String name;

  /// Where the way back leads.
  final String from;
  final List<RoomTab> tabs;

  /// The list to begin on, by its id; the first when there is none of that name.
  final String? start;

  @override
  State<RoomPage> createState() => _RoomPageState();
}

class _RoomPageState extends State<RoomPage> {
  late int _at = widget.tabs.indexWhere((t) => t.id == widget.start).clamp(0, widget.tabs.length - 1);
  bool _all = false;

  @override
  Widget build(BuildContext context) {
    final tab = widget.tabs[_at], all = tab.all;
    return PageTag.room(tab.id, label: widget.tabs.length > 1 ? '${widget.name}: ${tab.words}' : widget.name, open: all != null && !_all, child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(padding: const EdgeInsets.fromLTRB(20, 12, 20, 0), child: Crumb(path: <String>[widget.from, widget.name], onBack: (_) => Navigator.of(context).maybePop())),
          if (widget.tabs.length > 1 || all != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 6, 20, 0),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                if (widget.tabs.length > 1)
                  ChipLine(at: _at, chips: [
                    for (final (i, t) in widget.tabs.indexed)
                      ChoiceChip(key: Key('room-${t.id}'), label: Text(t.words), selected: i == _at, onSelected: (_) => setState(() {
                        _at = i;
                        _all = false;
                      })),
                  ]),
                if (all != null) FilterChip(key: const Key('room-all'), label: Text(tab.allWords), selected: _all, onSelected: (v) => setState(() => _all = v)),
              ]),
            ),
          Expanded(child: KeyedSubtree(key: ValueKey<String>('${tab.id}-$_all'), child: Builder(builder: _all && all != null ? all : tab.list))),
        ]),
      ),
    ));
  }
}

/// What can be started from a room, above its list.
class RoomActions extends StatelessWidget {
  const RoomActions(this.actions, {super.key});
  final List<(String, VoidCallback)> actions;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: ChipLine(chips: [for (final (words, onTap) in actions) ActionChip(key: Key('room-do-$words'), avatar: const Icon(Icons.add, size: 18), label: Text(words), onPressed: onTap)]),
      );
}

/// Opens one of the app's forms on its own page; it closes itself.
Future<void> openForm(BuildContext context, Widget Function(VoidCallback close) make) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (c) => Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: make(() => Navigator.of(c).pop())))));

/// Every record of one kind, newest first.
class FoundScroll extends StatefulWidget {
  const FoundScroll({super.key, required this.api, required this.door, this.kind, this.role, this.box, this.actions = const <(String, VoidCallback)>[], this.empty = 'Nothing recorded yet.'});
  final Object api;
  final FoundDoor door;
  final String? kind;
  final String? role;

  /// The words in the box that narrows the list; null for no box.
  final String? box;
  final List<(String, VoidCallback)> actions;
  final String empty;

  @override
  State<FoundScroll> createState() => _FoundScrollState();
}

class _FoundScrollState extends State<FoundScroll> {
  Timer? _wait;
  String _text = '';

  @override
  void dispose() {
    _wait?.cancel();
    super.dispose();
  }

  void _typed(String v) {
    _wait?.cancel();
    _wait = Timer(const Duration(milliseconds: 350), () {
      if (mounted) setState(() => _text = v.trim());
    });
  }

  @override
  Widget build(BuildContext context) {
    final api = widget.api, box = widget.box;
    final list = ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 88), children: [
      if (widget.actions.isNotEmpty) RoomActions(widget.actions),
      if (box != null) TextField(key: const Key('room-box'), onChanged: _typed, maxLength: 120, decoration: InputDecoration(labelText: box, counterText: '', prefixIcon: const Icon(Icons.search))),
      if (api is FinderApi) FoundList(api: api, door: widget.door, kind: widget.kind, role: widget.role, text: _text, empty: _text.isEmpty ? widget.empty : 'Nothing found for “$_text”.'),
    ]);
    final key = widget.role == null ? (widget.kind == 'messages' ? 'inbox' : widget.kind) : '${widget.role}s';
    // narrowed to some words, the orb is told which; always wrapped, so typing never loses its place
    return key == null ? list : PageTag.room(key, label: _text.isEmpty ? 'the $key' : 'what matches “$_text”', text: _text, child: list);
  }
}
