// The papers that were photographed (docs/decisions/papers.md): sending one, and the list of the ones kept. The engine reads the picture and words the card; the app only carries both.
import '../engine/assistant_panel.dart' show EngineCaptureFile;
import '../engine/engine_api.dart';

/// An engine that takes a photo of a paper (the real one over HTTP; the recorded demo does not).
abstract class PapersApi {
  /// Sends the pages of ONE paper, in order, and answers with the waiting action. [place] is where the person stood: "order:3" or "job:7". With [addTo] and [seen] they are more pages for a paper whose card already waits.
  Future<EngineResponse> sendPaper(List<EngineCaptureFile> pages, {required String idempotencyKey, String? place, String note = '', int? addTo, String? seen});

  /// Files something that came with a message as a paper.
  Future<EngineResponse> fileMessage(int messageId, {int? file});

  /// GET /engine/papers: the papers this person may see, newest first.
  Future<EngineResponse> papers();
}

class KeptPaper {
  const KeptPaper({required this.id, required this.title, required this.date, required this.number, required this.photos, this.documentId, this.orderId, this.jobId});
  final int id;
  final String title;
  final String date;
  final String number;
  final List<int> photos;
  final int? documentId;
  final int? orderId;
  final int? jobId;

  /// The record it belongs to, as (kind, id); null for a paper that was only kept.
  (String, int)? get home => documentId != null ? ('document', documentId!) : (orderId != null ? ('document', orderId!) : (jobId != null ? ('job', jobId!) : null));
}

/// Null when the answer could not be read.
List<KeptPaper>? parsePapers(int status, Object? body) {
  final r = body is Map ? body['result'] : null;
  final rows = r is Map ? r['papers'] : null;
  if (status != 200 || rows is! List) return null;
  int? whole(Object? v) => v is int ? v : null;
  String text(Object? v) => v is String ? v : '';
  return <KeptPaper>[
    for (final p in rows)
      if (p is Map && p['id'] is int && p['title'] is String)
        KeptPaper(
          id: p['id'] as int,
          title: p['title'] as String,
          date: text(p['date']),
          number: text(p['number']),
          photos: p['photos'] is List ? (p['photos'] as List).whereType<int>().toList() : const <int>[],
          documentId: whole(p['documentId']),
          orderId: whole(p['orderId']),
          jobId: whole(p['jobId']),
        ),
  ];
}
