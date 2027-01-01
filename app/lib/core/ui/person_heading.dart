// Whose page this is, and the way to them (docs/decisions/finding.md, "The name leads to the person"). Pierre, 2027-01-01, on a customer's finished path: "From here there is no way back to Mr Wards info card". A customer's or supplier's name at the top of a page opens their card, and calling, writing and driving to them stand beside it, for what is on file.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../engine/assistant_model.dart' show PartyEntry, parsePartyList;
import '../../engine/engine_api.dart';
import '../../engine/print_button.dart' show whatsAppTo;
import '../../engine/record_page.dart';
import '../../data/place.dart' show Place;
import '../office_theme.dart';
import 'where.dart' show showOnMap;

/// Opens the card of one customer or supplier; back is where the person was.
Future<void> openPerson(BuildContext context, EngineApi api, int id) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: api, kind: 'party', id: id)));

typedef WayOpener = Future<bool> Function(Uri url);
Future<bool> _outside(Uri url) => launchUrl(url, mode: LaunchMode.externalApplication);

class PersonHeading extends StatefulWidget {
  const PersonHeading({super.key, required this.api, required this.id, required this.name, this.nameKey, this.size = 29, this.onBack, this.opener = _outside});
  final EngineApi api;
  final int id;
  final String name;
  final Key? nameKey;
  final double size;

  /// What was changed on their card may show on this page.
  final VoidCallback? onBack;
  final WayOpener opener;

  @override
  State<PersonHeading> createState() => _PersonHeadingState();
}

class _PersonHeadingState extends State<PersonHeading> {
  PartyEntry? _who;

  @override
  void initState() {
    super.initState();
    unawaited(_read());
  }

  Future<void> _read() async {
    try {
      final r = await widget.api.read('/engine/parties?id=${widget.id}'), all = parsePartyList(r.status, r.body);
      if (mounted) setState(() => _who = all?.where((p) => p.id == widget.id).firstOrNull);
    } catch (_) {}   // the name still opens their card
  }

  Future<void> _open() async {
    await openPerson(context, widget.api, widget.id);
    if (!mounted) return;
    unawaited(_read());
    widget.onBack?.call();
  }

  Future<void> _go(Uri url) async {
    var open = false;
    try {
      open = await widget.opener(url);
    } catch (_) {}
    if (!open && mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text('That could not be opened from here.')));
  }

  Widget _way(String key, String words, IconData icon, VoidCallback go) => IconButton(key: Key('person-$key'), tooltip: words, onPressed: go, icon: Icon(icon, size: 22, color: OfficeColors.act), constraints: const BoxConstraints(minWidth: 44, minHeight: 48), padding: EdgeInsets.zero);

  @override
  Widget build(BuildContext context) {
    final w = _who, phone = w?.phone.trim() ?? '', at = w == null || (w.address.trim().isEmpty && w.mapPin == null) ? null : Place(address: w.address, pin: w.mapPin);
    return Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
      Expanded(
        child: Semantics(
          button: true,
          hint: 'Opens their card',
          child: InkWell(
            key: const Key('person-open'),
            onTap: _open,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Row(children: [
                Flexible(child: Text(widget.name, key: widget.nameKey, style: officeFigure(size: widget.size))),
                const Padding(padding: EdgeInsets.only(left: 2, top: 4), child: Icon(Icons.chevron_right, size: 24, color: OfficeColors.quiet)),
              ]),
            ),
          ),
        ),
      ),
      if (phone.isNotEmpty) _way('call', 'Call them', Icons.call_outlined, () => _go(Uri(scheme: 'tel', path: phone.replaceAll(RegExp(r'[^0-9+]'), '')))),
      if (phone.isNotEmpty) _way('whatsapp', 'WhatsApp them', Icons.chat_outlined, () => _go(whatsAppTo(phone, ''))),
      if (at != null) _way('map', 'Directions', Icons.directions_outlined, () => showOnMap(context, at)),
    ]);
  }
}
