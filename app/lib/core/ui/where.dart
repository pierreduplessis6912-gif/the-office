// An address on the map, everywhere there is one (docs/decisions/on-the-map.md). Pierre, 2026-12-29: "the where refers to the actual site or customers address, can we link that to a map, the same with wherever we have addresses".
// MapAddress shows one and opens it in the phone's own map; WhereField is where one is typed: a location that was sent on WhatsApp can be pasted straight into it and is kept as the exact spot.
import 'package:flutter/material.dart';

import '../../data/where_choice.dart';
import '../../engine/engine_api.dart';
import '../office_theme.dart';

Future<void> showOnMap(BuildContext context, Place at) async {
  final opened = await openMap(mapOf(at.pin ?? at.address));
  if (!opened && context.mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text('The map could not be opened on this device.')));
}

class MapAddress extends StatelessWidget {
  const MapAddress(this.at, {super.key, this.style = const TextStyle(fontWeight: FontWeight.w500), this.note = false});
  final Place at;
  final TextStyle style;

  /// Says whose address it is when the job has none of its own.
  final bool note;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        hint: 'Opens the map',
        child: InkWell(
          onTap: () => showOnMap(context, at),
          child: Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Flexible(child: Text('${at.address.isEmpty ? 'The exact spot, on the map' : at.address}${note && at.theirs ? ' (the customer\'s address)' : ''}', style: style.copyWith(decoration: TextDecoration.underline, decorationColor: OfficeColors.line))),
              const SizedBox(width: 6),
              Icon(at.pin == null ? Icons.map_outlined : Icons.place_outlined, size: 18, color: OfficeColors.orb),
            ]),
          ),
        ),
      );
}

class WhereField extends StatefulWidget {
  const WhereField({super.key, required this.choice, required this.api, required this.fieldKey, this.label = 'Where', this.help, this.outlined = false, this.enabled = true});
  final WhereChoice choice;
  final EngineApi api;
  final Key fieldKey;
  final String label;

  /// Said before how it works.
  final String? help;

  /// Among boxes with a border of their own.
  final bool outlined, enabled;

  @override
  State<WhereField> createState() => _WhereFieldState();
}

class _WhereFieldState extends State<WhereField> {
  static const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.4);
  static final ButtonStyle _left = TextButton.styleFrom(padding: const EdgeInsets.only(right: 14));

  @override
  void initState() {
    super.initState();
    widget.choice.api = widget.api;
  }

  @override
  void didUpdateWidget(WhereField old) {
    super.didUpdateWidget(old);
    widget.choice.api = widget.api;
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.choice,
        builder: (context, _) {
          final c = widget.choice, at = c.at, how = c.spot ? 'Type it, or paste a location somebody sent you.' : 'Type it.', theirs = c.address.isEmpty && c.pin == null ? c.theirs : null;
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            TextField(
              key: widget.fieldKey,
              controller: c.text,
              enabled: widget.enabled,
              minLines: 1,
              maxLines: 3,
              textCapitalization: TextCapitalization.words,
              decoration: InputDecoration(
                labelText: widget.label,
                border: widget.outlined ? const OutlineInputBorder() : null,
                helperText: theirs != null ? 'Left empty, it is at ${theirs.address.isEmpty ? 'the customer\'s spot on the map' : theirs.address}. Type another, or paste a location somebody sent you.' : widget.help == null ? how : '${widget.help} $how',
                helperMaxLines: 4,
              ),
            ),
            if (c.streets != Streets.quiet)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  switch (c.streets) { Streets.looking => 'Looking for streets…', Streets.none => 'No street found for that. Your own words are fine.', _ => 'The street search does not answer just now. Your own words are fine.' },
                  key: const Key('where-streets'),
                  style: _quiet,
                ),
              ),
            if (c.found.isNotEmpty)
              Container(
                key: const Key('where-found'),
                margin: const EdgeInsets.only(top: 8),
                decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(12), border: Border.all(color: OfficeColors.edge)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  for (final (i, p) in c.found.indexed)
                    InkWell(
                      key: Key('where-found-$i'),
                      onTap: () => c.take(p),
                      child: Padding(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12), child: Row(children: [Icon(p.pin == null ? Icons.map_outlined : Icons.place_outlined, size: 18, color: OfficeColors.orb), const SizedBox(width: 10), Expanded(child: Text(p.address))])),
                    ),
                  Padding(
                    padding: const EdgeInsets.only(left: 12),
                    child: Row(children: [
                      const Expanded(child: Text('Streets from OpenStreetMap', style: TextStyle(fontSize: 12, color: OfficeColors.quiet))),
                      TextButton(key: const Key('where-keep'), onPressed: c.closeFound, child: const Text('Keep mine')),
                    ]),
                  ),
                ]),
              ),
            if (c.pin != null)
              Row(children: [
                const Icon(Icons.place_outlined, size: 18, color: OfficeColors.orb),
                const SizedBox(width: 4),
                const Flexible(child: Text('Exact spot set', key: Key('where-pin'), style: _quiet)),
                TextButton(key: const Key('where-unpin'), onPressed: c.unpin, child: const Text('Take it off')),
              ]),
            if (c.said != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(c.said!, key: const Key('where-said'), style: _quiet)),
            Wrap(children: [
              if (at != null && !c.busy) TextButton(key: const Key('where-look'), style: _left, onPressed: () => showOnMap(context, at), child: const Text('See it on the map')),
              if (c.spot) TextButton(key: const Key('where-here'), style: _left, onPressed: c.busy || !widget.enabled ? null : c.here, child: Text(c.busy ? 'One moment…' : 'I\'m there now')),
            ]),
          ]);
        },
      );
}
