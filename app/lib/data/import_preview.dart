// A pasted or picked list, checked by the engine before anything is proposed (POST /engine/import/<parties|items>/preview, docs/decisions/engine-onboarding.md O3b): which column was taken for what, which rows would be added and which would not and why.
// Nothing here records anything; the preview is a read.
import '../engine/engine_api.dart';

/// An engine that can check a list (the real one over HTTP; the recorded demo cannot).
abstract class Importer {
  Future<EngineResponse> previewImport(String entity, String? role, String csv);
}

class ImportColumn {
  const ImportColumn(this.header, this.field);
  final String header;
  final String? field;
}

class ImportRow {
  const ImportRow({required this.line, required this.ok, this.name, this.reason, this.row});
  final int line;
  final bool ok;
  final String? name;
  final String? reason;
  final Map<String, Object?>? row;
}

class ImportPreviewData {
  const ImportPreviewData({required this.columns, required this.rows, required this.accepted, required this.refused, required this.truncated, this.problem});
  final List<ImportColumn> columns;
  final List<ImportRow> rows;
  final int accepted;
  final int refused;
  final bool truncated;
  final String? problem;

  /// The rows the engine would add, exactly as it showed them: this is what is proposed, so what is approved is what was shown.
  List<Map<String, Object?>> get acceptedRows => <Map<String, Object?>>[
        for (final r in rows)
          if (r.ok && r.row != null) r.row!,
      ];
}

ImportPreviewData? parseImportPreview(int status, Object? body) {
  if (status != 200 || body is! Map) return null;
  final r = body['result'];
  if (r is! Map) return null;
  final cols = <ImportColumn>[
    for (final h in (r['headers'] is List ? r['headers'] as List : const <Object?>[]))
      if (h is Map && h['header'] is String) ImportColumn(h['header'] as String, h['field'] is String ? h['field'] as String : null),
  ];
  final rows = <ImportRow>[
    for (final x in (r['rows'] is List ? r['rows'] as List : const <Object?>[]))
      if (x is Map && x['line'] is int)
        ImportRow(
          line: x['line'] as int,
          ok: x['ok'] == true,
          name: x['row'] is Map && (x['row'] as Map)['name'] is String ? (x['row'] as Map)['name'] as String : null,
          reason: x['reason'] is String ? x['reason'] as String : null,
          row: x['row'] is Map ? Map<String, Object?>.from(x['row'] as Map) : null,
        ),
  ];
  return ImportPreviewData(
    columns: cols,
    rows: rows,
    accepted: r['accepted'] is int ? r['accepted'] as int : rows.where((x) => x.ok).length,
    refused: r['refused'] is int ? r['refused'] as int : rows.where((x) => !x.ok).length,
    truncated: r['truncated'] == true,
    problem: r['problem'] is String ? r['problem'] as String : null,
  );
}
