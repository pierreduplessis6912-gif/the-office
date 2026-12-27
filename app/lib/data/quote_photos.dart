// Photos on a quote (docs/decisions/quote-page.md): the sample a customer chooses by, and floors already done. The phone only carries them; whether one may be shown is the engine's rule, and a photo of somebody's place is kept only when a person says the owner agreed.
import '../engine/engine_api.dart';

abstract class QuotePhotosApi {
  /// GET /engine/quotes/photos: finished work that may be shown, and each product's sample.
  Future<EngineResponse> quotePhotos();

  /// POST /engine/quotes/photos: what a photo is ({do: sample | work | remove, ...}).
  Future<EngineResponse> quotePhotoAct(Map<String, Object?> act);
}

class QuotePhoto {
  const QuotePhoto(this.photoId, {required this.work, this.caption = ''});
  final int photoId;

  /// Finished work; otherwise the sample of what is quoted.
  final bool work;
  final String caption;

  Map<String, Object?> toJson() => <String, Object?>{'photoId': photoId, 'kind': work ? 'work' : 'sample', 'caption': caption};

  static List<QuotePhoto> list(Object? v) => <QuotePhoto>[
        if (v is List)
          for (final p in v)
            if (p is Map && p['photoId'] is int) QuotePhoto(p['photoId']! as int, work: p['kind'] == 'work', caption: p['caption'] is String ? p['caption']! as String : ''),
      ];
}

/// As many as a quote can carry on one option.
const int mostPhotos = 8;

/// The finished work that may be shown, newest first; null when it could not be read.
List<QuotePhoto>? parseWork(int status, Object? body) {
  final r = body is Map ? body['result'] : null, work = r is Map ? r['work'] : null;
  if (status != 200 || work is! List) return null;
  return <QuotePhoto>[for (final p in work) if (p is Map && p['photoId'] is int) QuotePhoto(p['photoId']! as int, work: true, caption: p['caption'] is String ? p['caption']! as String : '')];
}

/// Keeps a photo and says what it is. Answers with its number, or why not.
Future<({int? id, String? problem})> keepPhoto(EngineApi api, List<int> bytes, {required String filename, required String contentType, required Map<String, Object?> Function(int photoId) act}) async {
  const failed = 'The photo could not be kept. Try again.';
  if (api is! QuotePhotosApi) return (id: null, problem: failed);
  String words(Object? body) => body is Map && body['message'] is String ? body['message']! as String : failed;
  try {
    final kept = await api.captureImage(bytes, kind: 'photo', intent: 'show', idempotencyKey: 'show-${DateTime.now().microsecondsSinceEpoch}', filename: filename, contentType: contentType), body = kept.body;
    final id = kept.status == 200 && body is Map ? body['captureId'] : null;
    if (id is! int) return (id: null, problem: words(body));
    final said = await (api as QuotePhotosApi).quotePhotoAct(act(id));
    return said.status == 200 ? (id: id, problem: null) : (id: null, problem: words(said.body));
  } on Object {
    return (id: null, problem: failed);
  }
}
