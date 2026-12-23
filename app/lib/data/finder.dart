// Finding any record (docs/decisions/finding.md): what is asked of the engine and the rows it gives back. The engine decides what fits, in what order, and who may see it.
import '../engine/engine_api.dart';

abstract class FinderApi {
  /// GET /engine/find. [party] keeps only what belongs to that customer or supplier; [role] (customer or supplier) goes with people. [kind] is one of the engine's words (invoices, bills, payments…); [open] keeps only what is still open.
  Future<EngineResponse> find({String text = '', String? kind, int? party, String? role, bool open = false, int offset = 0});
}

class FoundRecord {
  const FoundRecord({required this.kind, required this.id, required this.title, this.who = '', this.date = '', this.amountMinor, this.status = '', this.openMinor});

  /// What kind of page opens it: document, movement, party, item, job, lead, case, asset, message or paper.
  final String kind;
  final int id;
  final String title;
  final String who;
  final String date;
  final int? amountMinor;
  final String status;

  /// What is still to pay, when only part of it was.
  final int? openMinor;
}

class FoundRecords {
  const FoundRecords(this.rows, {this.more = false, this.openMinor});
  final List<FoundRecord> rows;
  final bool more;
  final int? openMinor;
}

/// Null when the answer could not be read.
FoundRecords? parseFound(int status, Object? body) {
  final r = body is Map ? body['result'] : null;
  final rows = r is Map ? r['records'] : null;
  if (status != 200 || r is! Map || rows is! List) return null;
  String text(Object? v) => v is String ? v : '';
  int? whole(Object? v) => v is int ? v : null;
  final out = <FoundRecord>[];
  for (final m in rows) {
    final ref = m is Map ? m['ref'] : null;
    if (m is! Map || ref is! Map || ref['kind'] is! String || ref['id'] is! int || m['title'] is! String) continue;
    out.add(FoundRecord(kind: ref['kind'] as String, id: ref['id'] as int, title: m['title'] as String, who: text(m['who']), date: text(m['date']), amountMinor: whole(m['amountMinor']), status: text(m['status']), openMinor: whole(m['openMinor'])));
  }
  return FoundRecords(out, more: r['more'] == true, openMinor: whole(r['openMinor']));
}
