// A snag on a job, and what it needs (docs/decisions/snags.md), as the engine sent it. No widgets; where a thing stands is the engine's own word.
import '../engine/engine_api.dart' show EngineResponse;
import 'stock_line.dart' show Pack, amountWords, packOf;

abstract class SnagLocalApi {
  /// POST /engine/jobs/snag-local: somebody gets it from a shop close by, or not after all. Kept at once.
  Future<EngineResponse> snagLocal(int snagId, int itemId, bool local);
}

/// Keeps the choice; why it could not be, or null.
Future<String?> keepSnagLocal(Object api, int snagId, int itemId, bool local) async {
  if (api is! SnagLocalApi) return 'That cannot be changed from here.';
  try {
    final r = await api.snagLocal(snagId, itemId, local), b = r.body;
    return r.status == 200 ? null : b is Map && b['message'] is String ? b['message'] as String : 'That could not be kept. Try again.';
  } catch (_) {
    return 'That could not be kept. Check your signal and try again.';
  }
}

/// One thing a snag needs: a product, or words for what is not on the list ([itemId] null).
class SnagNeed {
  const SnagNeed({required this.key, required this.name, required this.milli, this.itemId, this.unit = '', this.pack, this.stands = 'order', this.toBuyMilli = 0, this.orderId, this.number, this.supplier, this.expectedOn, this.late = false, this.alone = false, this.supplierId});
  final String key, name, unit, stands;
  final int milli, toBuyMilli;
  final int? itemId, orderId, number, supplierId;
  final Pack? pack;
  final String? supplier, expectedOn;
  final bool late;

  /// Its order holds nothing else, so it can be cancelled for this alone.
  final bool alone;

  String get amount => itemId == null ? (milli == 1000 ? '' : '${milli ~/ 1000}') : amountWords(milli, unit, pack);
}

class JobSnag {
  const JobSnag(this.id, this.note, {this.needs = const <SnagNeed>[], this.stands = 'none', this.late = false, this.fixOn, this.fixer});
  final int id;
  final String note;
  final List<SnagNeed> needs;

  /// none (it needs nothing), order, way or here.
  final String stands;
  final bool late;

  /// The day somebody goes to fix it, and who.
  final String? fixOn, fixer;

  /// What is to be ordered from a supplier, by product.
  List<SnagNeed> get toOrder => needs.where((n) => n.stands == 'order' && n.itemId != null && n.toBuyMilli > 0).toList();
}

/// The open ones; one without a number or a note is left out.
List<JobSnag> parseSnags(Object? v) => <JobSnag>[
      for (final s in v is List ? v : const <Object?>[])
        if (s is Map && s['open'] == true && s['id'] is int && s['note'] is String && (s['note'] as String).isNotEmpty)
          JobSnag(
            s['id'] as int,
            s['note'] as String,
            stands: s['stands'] is String ? s['stands'] as String : 'none',
            late: s['late'] == true,
            fixOn: s['fixOn'] is String ? s['fixOn'] as String : null,
            fixer: s['fixer'] is String ? s['fixer'] as String : null,
            needs: <SnagNeed>[
              for (final n in s['needs'] is List ? s['needs'] as List : const <Object?>[])
                if (n is Map && n['key'] is String && n['name'] is String && n['quantityMilli'] is int)
                  SnagNeed(
                    key: n['key'] as String,
                    name: n['name'] as String,
                    milli: n['quantityMilli'] as int,
                    itemId: n['itemId'] is int ? n['itemId'] as int : null,
                    unit: n['unit'] is String ? n['unit'] as String : '',
                    pack: packOf(n['pack']),
                    stands: n['stands'] is String ? n['stands'] as String : 'order',
                    toBuyMilli: n['toBuyMilli'] is int ? n['toBuyMilli'] as int : 0,
                    orderId: n['orderId'] is int ? n['orderId'] as int : null,
                    number: n['number'] is int ? n['number'] as int : null,
                    supplier: n['supplier'] is String ? n['supplier'] as String : null,
                    expectedOn: n['expectedOn'] is String ? n['expectedOn'] as String : null,
                    late: n['late'] == true,
                    alone: n['alone'] == true,
                    supplierId: n['supplierId'] is int ? n['supplierId'] as int : null,
                  ),
            ],
          ),
    ];

/// A snag that was put right: it stays on the job (docs/decisions/snags.md, section 6).
class FixedSnag {
  const FixedSnag({required this.id, required this.note, this.fixedOn, this.fixer, this.used = const <String>[], this.local = const <String>[], this.costMinor});
  final int id;
  final String note;
  final String? fixedOn, fixer;

  /// What went in from the shelf, and what was bought in a shop.
  final List<String> used, local;

  /// What the stock in it cost; null for somebody who may not see that.
  final int? costMinor;
}

List<FixedSnag> parseFixed(Object? v) => <FixedSnag>[
      for (final s in v is List ? v : const <Object?>[])
        if (s is Map && s['open'] == false && s['id'] is int && s['note'] is String)
          FixedSnag(
            id: s['id'] as int,
            note: s['note'] as String,
            fixedOn: s['fixedOn'] is String ? s['fixedOn'] as String : null,
            fixer: s['fixer'] is String ? s['fixer'] as String : null,
            costMinor: s['costMinor'] is int ? s['costMinor'] as int : null,
            used: <String>[for (final u in s['used'] is List ? s['used'] as List : const <Object?>[]) if (u is Map && u['name'] is String && u['quantityMilli'] is int) '${u['name']}, ${amountWords(u['quantityMilli'] as int, u['unit'] is String ? u['unit'] as String : '', null)}'],
            local: <String>[for (final l in s['local'] is List ? s['local'] as List : const <Object?>[]) if (l is String) l],
          ),
    ];

/// An order with something on it for this job.
class JobOrder {
  const JobOrder({required this.id, required this.supplier, this.number, this.stands = 'way', this.part = false, this.expectedOn, this.snag});
  final int id;
  final int? number;
  final String supplier, stands;
  final bool part;
  final String? expectedOn, snag;
}

List<JobOrder> parseJobOrders(Object? v) => <JobOrder>[
      for (final o in v is List ? v : const <Object?>[])
        if (o is Map && o['id'] is int)
          JobOrder(id: o['id'] as int, number: o['number'] is int ? o['number'] as int : null, supplier: o['supplier'] is String ? o['supplier'] as String : 'A supplier', stands: o['stands'] is String ? o['stands'] as String : 'way', part: o['part'] == true, expectedOn: o['expectedOn'] is String ? o['expectedOn'] as String : null, snag: o['snag'] is String ? o['snag'] as String : null),
    ];
