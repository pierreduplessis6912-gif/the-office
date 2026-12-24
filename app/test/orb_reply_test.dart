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
  test('a failure is not drawn as an answer (a held proposal is: see below)', () {
    expect(parseOrbReply(500, <String, Object?>{'error': 'x'}), isNull);
    expect(parseOrbReply(200, 'junk'), isNull);
  });
  test('the capability that answered is kept, so the next sentence can say what the last one was', () {
    final a = parseOrbReply(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'reports.price_change'}, 'result': <String, Object?>{}});
    expect(a!.capability, 'reports.price_change');
    final m = parseOrbReply(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'reports.margin'}, 'result': <String, Object?>{'found': false, 'reason': 'not_tied_to_a_job'}});
    expect(m!.capability, 'reports.margin');
  });

  group('conversation replies', () {
    test('words come first, with the figures of each read drawn beside them and a held change said to be waiting', () {
      final a = parseConverseReply(200, <String, Object?>{
        'status': 'conversed',
        'reply': <String, Object?>{'text': 'Two customers owe you R1 310.', 'via': 'x'},
        'reads': <Object?>[
          <String, Object?>{'capability': 'reports.aged_receivables', 'result': <String, Object?>{'buckets': <Object?>[], 'totalMinor': 131000}},
        ],
        'held': <Object?>[<String, Object?>{'capability': 'job.create', 'actionId': 3, 'message': 'Making a job is held for confirmation.'}],
        'steps': 1,
      });
      expect(a!.notes.first, 'Two customers owe you R1 310.');
      expect(a.notes.any((n) => n.contains('Waiting for your approval')), isTrue);
    });
    test('when the engine dropped the words the figures are given and it says so', () {
      final a = parseConverseReply(200, <String, Object?>{'status': 'conversed', 'reply': null, 'reads': <Object?>[], 'held': <Object?>[], 'steps': 0});
      expect(a!.views, isEmpty);
      expect(a.notes.single, contains('could not answer'));
    });
    test('a word learnt, or forgotten, is said', () {
      final a = parseConverseReply(200, <String, Object?>{
        'status': 'conversed',
        'reply': <String, Object?>{'text': 'Got it.', 'via': 'x'},
        'reads': <Object?>[],
        'held': <Object?>[],
        'steps': 1,
        'learnt': <Object?>[<String, Object?>{'term': 'the slate', 'meaning': 'he pays at month end', 'memoryId': 4}, <String, Object?>{'term': 'old', 'meaning': 'x', 'memoryId': 2, 'forgot': true}],
      });
      expect(a!.notes, contains('Added to your glossary: the slate means he pays at month end.'));
      expect(a.notes, contains('Removed from your glossary: old.'));
    });
    test('not understood and unavailable are said plainly', () {
      expect(parseConverseReply(422, <String, Object?>{'error': 'not_understood', 'message': 'No.'})!.notes.single, 'No.');
      expect(parseConverseReply(503, <String, Object?>{'error': 'model_unavailable', 'message': 'Try later.'})!.title, 'Try again');
    });
    test('anything else is not drawn', () {
      expect(parseConverseReply(500, <String, Object?>{}), isNull);
    });
  });

  group('a held proposal', () {
    test('is shown as waiting for approval, in the engine\'s own words, and says nothing is recorded', () {
      final a = parseOrbReply(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Add Tile Co as a supplier. Waiting for approval.', 'understood': <String, Object?>{'capability': 'party.create'}});
      expect(a!.title, 'Waiting for your approval');
      expect(a.notes.first, 'Add Tile Co as a supplier. Waiting for approval.');
      expect(a.notes, contains('Nothing is recorded until you approve it.'));
    });
    test('without words it still says it is waiting', () {
      expect(parseOrbReply(200, <String, Object?>{'status': 'held', 'actionId': 7})!.notes.first, 'This is waiting for your approval.');
    });
  });

  test("the engine's own reason is said, never a number (his phone, 2026-12-24: 'the engine answered 404')", () {
    final a = parseOrbReply(404, <String, Object?>{'error': 'not_found', 'message': "There is no customer called Pierce plumbing. Did you mean Pierre's Plumbing?"})!;
    expect(a.title, 'Not found');
    expect(a.notes.single, endsWith("Did you mean Pierre's Plumbing?"));
    expect(parseOrbReply(403, <String, Object?>{'error': 'not_permitted', 'message': 'You may not see that.'})!.notes.single, 'You may not see that.');
    expect(parseOrbReply(404, <String, Object?>{'error': 'not_found'}), isNull);
    expect(parseOrbReply(503, <String, Object?>{'error': 'model_unavailable', 'message': 'x'}), isNull);
  });
}
