// A snag on a job, and what it needs (docs/decisions/snags.md), as the engine sent it. No widgets; where a thing stands is the engine's own word.
import 'stock_line.dart' show Pack, amountWords, packOf;

/// One thing a snag needs: a product, or words for what is not on the list ([itemId] null).
class SnagNeed {
  const SnagNeed({required this.key, required this.name, required this.milli, this.itemId, this.unit = '', this.pack, this.stands = 'order', this.toBuyMilli = 0, this.orderId, this.number, this.supplier, this.expectedOn, this.late = false});
  final String key, name, unit, stands;
  final int milli, toBuyMilli;
  final int? itemId, orderId, number;
  final Pack? pack;
  final String? supplier, expectedOn;
  final bool late;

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
                  ),
            ],
          ),
    ];
