// The side-by-side of a quotation and its what-if options (GET-like read: POST /engine/quotes/compare). The app only READS what the engine worked out: every price, cost, profit and margin arrives finished and is only formatted here.
// Nothing is computed in the app. Every reader is defensive: it never throws and returns null (or leaves a field out) when the answer is not the expected shape.
import '../engine/engine_api.dart';

/// An engine that can compare a quotation with its options (the real one over HTTP; the recorded demo does not).
abstract class QuoteCompareApi {
  /// POST /engine/quotes/compare {quotationId}: the original and each live option, with lines and totals.
  Future<EngineResponse> quoteCompare(int quotationId);

  /// POST /engine/quotes/scenarios: make a what-if option (swap one product for another). A working copy, recorded at once and attributed; it changes nothing on the books.
  Future<EngineResponse> addQuoteOption({required int quotationId, required int fromItemId, required int toItemId, String? unit, String? name});

  /// POST /engine/quotes/compare with a preview: the same answer, with one option priced at the margin asked and NOTHING recorded (the dial while it is being dragged).
  Future<EngineResponse> previewQuoteMargin({required int quotationId, required int scenarioId, required double marginPercent});

  /// POST /engine/quotes/scenarios/margin: record the margin an option is priced at (the dial let go, or a spoken margin). A working copy, recorded at once.
  Future<EngineResponse> setQuoteMargin({required int scenarioId, required double marginPercent});

  /// POST /engine/quotes/scenarios/drop: put an option away.
  Future<EngineResponse> dropQuoteOption(int scenarioId);

  /// POST /engine/quotes/compare with a reprice: the quote's own lines priced at the margin asked (lines with a listed cost; the rest stay as they are). NOTHING is recorded.
  Future<EngineResponse> previewQuoteReprice({required int quotationId, required double marginPercent});
}

class CompareLine {
  final String description;
  final int quantityMilli;
  final String unit;
  final int? netMinor;
  final int? costMinor;
  final String source; // original, carried or new
  final String why;
  final int? itemId; // the stock item the line is for, when it has one
  const CompareLine({this.itemId, required this.description, required this.quantityMilli, required this.unit, required this.netMinor, required this.costMinor, required this.source, required this.why});
}

class CompareOption {
  final int scenarioId; // 0 for the original
  final String label;
  final String unavailable; // empty when the option can be shown
  final List<CompareLine> lines;
  final int netMinor;
  final int costMinor;
  final int profitMinor;
  final double? marginPercent;
  final int unpricedLines;
  final double? priceMarginPercent; // the margin the option is priced at (null when it could not be worked out)
  final double? carriedMarginPercent; // the margin it carried from the part it replaces
  final double? usualMarginPercent; // what the owner normally makes on the product swapped in: a second marker, never applied by itself
  final bool marginChosen; // set by the dial or said aloud
  final int vsNetMinor; // difference from the original, as the engine worked it out
  final int vsProfitMinor;
  final String note;
  final String marginNote;
  const CompareOption({
    required this.scenarioId,
    required this.label,
    required this.unavailable,
    required this.lines,
    required this.netMinor,
    required this.costMinor,
    required this.profitMinor,
    required this.marginPercent,
    required this.unpricedLines,
    required this.priceMarginPercent,
    required this.carriedMarginPercent,
    this.usualMarginPercent,
    required this.marginChosen,
    required this.vsNetMinor,
    required this.vsProfitMinor,
    required this.note,
    required this.marginNote,
  });
  bool get isOriginal => scenarioId == 0;
  bool get canBeTaken => !isOriginal && unavailable.isEmpty && unpricedLines == 0;
}

/// One product the engine thinks an unlinked line might be (its words point at it); a person decides.
class LinkCandidate {
  final int itemId;
  final String name;
  const LinkCandidate({required this.itemId, required this.name});
}

/// A quote line that names no stock item, so it cannot be costed and a swap cannot tell what it belongs with.
class UnlinkedLine {
  final int lineNo;
  final String description;
  final List<LinkCandidate> candidates;
  const UnlinkedLine({required this.lineNo, required this.description, required this.candidates});
}

class QuoteCompareView {
  final int quotationId;
  final List<CompareOption> options;
  final String note;
  final List<UnlinkedLine> unlinked;
  const QuoteCompareView({required this.quotationId, required this.options, required this.note, this.unlinked = const <UnlinkedLine>[]});
}

List<UnlinkedLine> _unlinked(Object? raw) {
  if (raw is! List) return const <UnlinkedLine>[];
  final out = <UnlinkedLine>[];
  for (final e in raw) {
    if (e is! Map) continue;
    final no = _int(e['lineNo']);
    final d = e['description'];
    if (no == null || d is! String) continue;
    final cands = <LinkCandidate>[];
    final rc = e['candidates'];
    if (rc is List) {
      for (final c in rc) {
        if (c is Map && _int(c['itemId']) != null && c['name'] is String) cands.add(LinkCandidate(itemId: _int(c['itemId'])!, name: c['name'] as String));
      }
    }
    out.add(UnlinkedLine(lineNo: no, description: d, candidates: cands));
  }
  return out;
}

int? _int(Object? v) => v is int ? v : (v is num && v == v.roundToDouble() ? v.toInt() : null);

CompareLine? _line(Object? v) {
  if (v is! Map) return null;
  final description = v['description'];
  final qty = _int(v['quantityMilli']);
  if (description is! String || qty == null) return null;
  return CompareLine(
    description: description,
    quantityMilli: qty,
    unit: v['unit'] is String ? v['unit'] as String : '',
    netMinor: _int(v['netMinor']),
    costMinor: _int(v['costMinor']),
    source: v['source'] is String ? v['source'] as String : '',
    why: v['why'] is String ? v['why'] as String : '',
    itemId: _int(v['itemId']),
  );
}

CompareOption? _option(Object? v) {
  if (v is! Map) return null;
  final label = v['label'];
  if (label is! String) return null;
  final scenarioId = v['scenarioId'] == null ? 0 : _int(v['scenarioId']);
  if (scenarioId == null) return null;
  final unavailable = v['unavailable'] is String ? v['unavailable'] as String : '';
  final lines = <CompareLine>[];
  final rawLines = v['lines'];
  if (rawLines is List) {
    for (final l in rawLines) {
      final line = _line(l);
      if (line != null) lines.add(line);
    }
  }
  final totals = v['totals'] is Map ? v['totals'] as Map : const <Object?, Object?>{};
  final vs = v['vsOriginal'] is Map ? v['vsOriginal'] as Map : const <Object?, Object?>{};
  final margin = totals['marginPercent'];
  return CompareOption(
    scenarioId: scenarioId,
    label: label,
    unavailable: unavailable,
    lines: lines,
    netMinor: _int(totals['netMinor']) ?? 0,
    costMinor: _int(totals['costMinor']) ?? 0,
    profitMinor: _int(totals['profitMinor']) ?? 0,
    marginPercent: margin is num ? margin.toDouble() : null,
    unpricedLines: _int(totals['unpricedLines']) ?? 0,
    priceMarginPercent: v['marginPercent'] is num ? (v['marginPercent'] as num).toDouble() : null,
    carriedMarginPercent: v['carriedMarginPercent'] is num ? (v['carriedMarginPercent'] as num).toDouble() : null,
    usualMarginPercent: v['usualMarginPercent'] is num ? (v['usualMarginPercent'] as num).toDouble() : null,
    marginChosen: v['marginChosen'] == true,
    vsNetMinor: _int(vs['netMinor']) ?? 0,
    vsProfitMinor: _int(vs['profitMinor']) ?? 0,
    note: v['note'] is String ? v['note'] as String : '',
    marginNote: v['marginNote'] is String ? v['marginNote'] as String : '',
  );
}

/// The compare answer as options, original first. Null when the engine refused or the answer is not the expected shape.
QuoteCompareView? parseQuoteCompare(int status, Object? body) {
  if (status != 200 || body is! Map || body['status'] != 'ok') return null;
  final result = body['result'];
  if (result is! Map) return null;
  final quotationId = _int(result['quotationId']);
  final raw = result['options'];
  if (quotationId == null || raw is! List) return null;
  final options = <CompareOption>[];
  for (final o in raw) {
    final option = _option(o);
    if (option != null) options.add(option);
  }
  if (options.isEmpty) return null;
  return QuoteCompareView(quotationId: quotationId, options: options, note: result['note'] is String ? result['note'] as String : '', unlinked: _unlinked(result['unlinked']));
}

/// The words to show when the engine refused a request (its own message), or a plain fallback.
String refusalWords(Object? body, String fallback) {
  if (body is Map && body['message'] is String && (body['message'] as String).isNotEmpty) return body['message'] as String;
  return fallback;
}

/// The quote priced at a margin, as the engine worked it out (a what-if; nothing recorded).
class RepricedQuote {
  final double marginPercent;
  final int netMinor;
  final int costMinor;
  final int profitMinor;
  final int vsNetMinor;
  final int vsProfitMinor;
  final int repricedLines;
  final int leftAsIs;
  final String note;
  const RepricedQuote({required this.marginPercent, required this.netMinor, required this.costMinor, required this.profitMinor, required this.vsNetMinor, required this.vsProfitMinor, required this.repricedLines, required this.leftAsIs, required this.note});
  bool get canBeApplied => repricedLines > 0;
}

/// The `repriced` figure of a compare answer. Null when the engine refused or the answer is not the expected shape.
RepricedQuote? parseRepriced(int status, Object? body) {
  if (status != 200 || body is! Map || body['status'] != 'ok') return null;
  final result = body['result'];
  final r = result is Map ? result['repriced'] : null;
  if (r is! Map) return null;
  final totals = r['totals'] is Map ? r['totals'] as Map : const <Object?, Object?>{};
  final vs = r['vsOriginal'] is Map ? r['vsOriginal'] as Map : const <Object?, Object?>{};
  final m = r['marginPercent'];
  final net = _int(totals['netMinor']);
  if (m is! num || net == null) return null;
  return RepricedQuote(
    marginPercent: m.toDouble(),
    netMinor: net,
    costMinor: _int(totals['costMinor']) ?? 0,
    profitMinor: _int(totals['profitMinor']) ?? 0,
    vsNetMinor: _int(vs['netMinor']) ?? 0,
    vsProfitMinor: _int(vs['profitMinor']) ?? 0,
    repricedLines: _int(r['repricedLines']) ?? 0,
    leftAsIs: _int(r['leftAsIs']) ?? 0,
    note: r['note'] is String ? r['note'] as String : '',
  );
}
