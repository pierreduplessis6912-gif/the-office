import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/orb_reply.dart';

void main() {
  test('needs_page is said plainly, in the engine\'s words', () {
    final a = parseOrbReply(409, <String, Object?>{'error': 'needs_page', 'message': 'Open the invoice or the job you mean, and ask again from there.'});
    expect(a, isNotNull);
    expect(a!.notes.single, contains('Open the invoice or the job'));
  });
  test('not understood is said plainly and nothing is drawn', () {
    final a = parseOrbReply(422, <String, Object?>{'error': 'not_understood', 'message': 'I did not understand that.'});
    expect(a!.views, isEmpty);
    expect(a.notes.single, 'I did not understand that.');
  });
  test('a margin answer is drawn as the margin answer', () {
    final a = parseOrbReply(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'reports.margin'}, 'result': <String, Object?>{'found': false, 'reason': 'not_tied_to_a_job'}});
    expect(a!.title, 'Margin');
    expect(a.notes.single, contains('not tied to a job'));
  });
  test('another read shows the engine\'s own words when it has them, and says so honestly when it has none', () {
    final told = parseOrbReply(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'reports.price_change'}, 'result': <String, Object?>{}, 'told': <String, Object?>{'text': 'Nothing has changed price.'}});
    expect(told!.notes.single, 'Nothing has changed price.');
    final bare = parseOrbReply(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'reports.price_change'}, 'result': <String, Object?>{}});
    expect(bare!.notes.single, contains('cannot draw that kind of answer yet'));
  });
  test('a failure or a held write is not drawn as an answer', () {
    expect(parseOrbReply(500, <String, Object?>{'error': 'x'}), isNull);
    expect(parseOrbReply(200, <String, Object?>{'status': 'held', 'actionId': 3}), isNull);
    expect(parseOrbReply(200, 'junk'), isNull);
  });
  test('the capability that answered is kept, so the next sentence can say what the last one was', () {
    final a = parseOrbReply(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'reports.price_change'}, 'result': <String, Object?>{}});
    expect(a!.capability, 'reports.price_change');
    final m = parseOrbReply(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'reports.margin'}, 'result': <String, Object?>{'found': false, 'reason': 'not_tied_to_a_job'}});
    expect(m!.capability, 'reports.margin');
  });
}
