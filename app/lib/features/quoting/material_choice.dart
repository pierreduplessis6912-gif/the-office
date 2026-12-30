// What the person chose about the material of one accepted quote, and what the engine makes of it. The page (after_yes_page.dart) asks it what the red button says; the card (material_card.dart) draws it.
import 'package:flutter/widgets.dart';

import '../../data/material.dart' as m;
import '../../engine/engine_api.dart';

class _Chose {
  bool off = false;
  int? supplierId, quantityMilli;
}

class MaterialChoice extends ChangeNotifier {
  MaterialChoice(this._api, this.quotationId);
  final EngineApi _api;
  final int quotationId;
  final Map<int, _Chose> _chosen = <int, _Chose>{};
  bool? _vat;
  int _asked = 0;
  bool _gone = false, working = false, failed = false;

  /// The person said there is nothing to order here.
  bool skipped = false;
  m.Material? now;

  /// Where the first open question is drawn, so the red button can lead to it.
  final GlobalKey question = GlobalKey();

  /// Orders made on this page that were not sent yet.
  final Set<int> toSend = <int>{};

  @override
  void dispose() {
    _gone = true;
    super.dispose();
  }

  Map<String, Object?> get say {
    final choose = <Map<String, Object?>>[
      for (final e in _chosen.entries)
        if (e.value.off || e.value.supplierId != null || e.value.quantityMilli != null)
          <String, Object?>{'itemId': e.key, if (e.value.off) 'off': true else ...<String, Object?>{if (e.value.supplierId != null) 'supplierId': e.value.supplierId, if (e.value.quantityMilli != null) 'quantityMilli': e.value.quantityMilli}},
    ];
    return <String, Object?>{if (_vat != null) 'vat': _vat, if (choose.isNotEmpty) 'choose': choose};
  }

  /// What is sent for approval: what nobody has a price for is left out of it, and the card has said so.
  Map<String, Object?> get order {
    final s = say, none = now!.rows.where((r) => r.asks == 'price').map((r) => <String, Object?>{'itemId': r.itemId, 'off': true});
    final choose = <Object?>[...?(s['choose'] as List<Object?>?), ...none];
    return <String, Object?>{'quotationId': quotationId, if (s['vat'] != null) 'vat': s['vat'], if (choose.isNotEmpty) 'choose': choose};
  }

  Future<void> read() async {
    final api = _api, mine = ++_asked;
    if (api is! m.MaterialApi) return;
    working = true;
    if (!_gone) notifyListeners();
    m.Material? got;
    var refused = false;
    try {
      final r = await (api as m.MaterialApi).quoteMaterial(quotationId, say);
      got = m.parseMaterial(r.status, r.body);
      refused = got == null && r.status >= 400 && r.status < 500;
    } catch (_) {/* said on the card */}
    if (_gone || mine != _asked) return;
    working = false;
    failed = got == null && !refused;
    if (got != null || refused) now = got;
    notifyListeners();
  }

  void _change(int itemId, void Function(_Chose) how) {
    how(_chosen.putIfAbsent(itemId, _Chose.new));
    read();
  }

  void leaveOut(int itemId, bool off) => _change(itemId, (c) => c.off = off);
  void from(int itemId, int supplierId) => _change(itemId, (c) => c.supplierId = supplierId);

  /// One pack more or less, or one of its unit when it has no pack.
  void amount(m.Need n, int by) {
    final holds = n.packHoldsMilli ?? 1000, count = (n.packCount ?? ((n.quantityMilli ?? 0) / 1000).ceil()) + by;
    if (count < 1) return;
    _change(n.itemId, (c) => c.quantityMilli = n.packHoldsMilli == null ? count * 1000 : count * holds - (holds > count ? count : 0));   // a hair under a whole number of packs, so rounding never adds one
  }

  /// Got from a shop close by, or not after all: kept at once, and nothing is ordered for it. Why it could not be, or null.
  Future<String?> local(m.Need n, bool on) async {
    final api = _api;
    if (api is! m.MaterialApi) return null;
    String? why = 'That could not be kept. Try again.';
    try {
      final r = await (api as m.MaterialApi).quoteLocal(quotationId, n.itemId, on), b = r.body;
      why = r.status == 200 ? null : b is Map && b['message'] is String ? b['message'] as String : why;
    } catch (_) {/* said below */}
    if (why == null) await read();
    return why;
  }

  /// What was chosen and is not here yet: the shopping list.
  List<m.Need> get shopping => <m.Need>[for (final n in now?.rows ?? const <m.Need>[]) if (n.local && n.lack != null) n];

  void setVat(bool v) {
    _vat = v;
    read();
  }

  void skip(bool v) {
    skipped = v;
    notifyListeners();
  }

  /// Those choices were for what has now been ordered.
  void ordered() => _chosen.clear();

  bool get shown => failed || (now != null && now!.may && (now!.rows.isNotEmpty || now!.made.isNotEmpty));

  /// Something can be kept or ordered.
  bool get waiting => now != null && now!.may && !skipped && now!.rows.any((r) => !r.off && (r.keepMilli > 0 || r.netMinor != null || r.asks == 'who'));

  /// What has to be answered first.
  String? get missing {
    if (now!.rows.any((r) => r.asks == 'who')) return 'Choose a supplier';
    return now!.orders > 0 && now!.vat == null ? 'Say if VAT is added' : null;
  }

  String get words => now!.orders == 0 ? 'Keep the stock for this job' : now!.orders == 1 ? 'Order the material' : 'Make the ${now!.orders} orders';
  m.MadeOrder? get unsent => now?.made.where((o) => toSend.contains(o.id) && !o.sent).firstOrNull;
}
