// When a spoken message is over, and which words count (docs/decisions/orb-hearing.md). Run in CI.
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/one_utterance.dart';

void main() {
  /// Starts one, and keeps what came of it.
  ({OneUtterance u, List<String?> got, List<int> closed}) begin() {
    final got = <String?>[], closed = <int>[];
    final u = OneUtterance(onEnough: () => closed.add(1));
    u.words.then(got.add);
    return (u: u, got: got, closed: closed);
  }

  testWidgets('two seconds of quiet after the last new word ends it, and the last version of the words is waited for', (t) async {
    final x = begin();
    x.u.heard('remind sipo');
    await t.pump(const Duration(milliseconds: 1900));
    expect(x.closed, isEmpty);
    await t.pump(const Duration(milliseconds: 200));
    expect(x.closed, [1]);
    expect(x.got, isEmpty, reason: 'the final version has not come yet');
    x.u.heard('Remind Sipho', last: true);
    await t.pump();
    expect(x.got, ['Remind Sipho']);
  });

  testWidgets('a long story with short pauses is heard to its end, well past half a minute', (t) async {
    final x = begin();
    var said = '';
    for (var i = 0; i < 40; i++) {
      said = '$said word$i'.trim();
      x.u.heard(said);
      await t.pump(const Duration(milliseconds: 1500));
    }
    expect(x.closed, isEmpty);
    await t.pump(const Duration(seconds: 1));
    await t.pump(const Duration(seconds: 1));
    expect(x.closed, [1]);
    expect(x.got, [said]);
  });

  testWidgets('talking without end stops at two minutes', (t) async {
    final x = begin();
    for (var i = 0; i < 125; i++) {
      x.u.heard('and $i');
      await t.pump(const Duration(seconds: 1));
    }
    expect(x.closed, [1]);
    expect(x.got.single, startsWith('and 1'));
  });

  testWidgets('nothing said: it gives up after six seconds and says so with null', (t) async {
    final x = begin();
    await t.pump(const Duration(seconds: 5));
    expect(x.closed, isEmpty);
    await t.pump(const Duration(seconds: 2));
    await t.pump(const Duration(seconds: 1));
    expect(x.closed, [1]);
    expect(x.got, [null]);
  });

  testWidgets('the same words again are not new words, and an empty last version never wipes out what was heard', (t) async {
    final x = begin();
    x.u.heard('who owes me');
    await t.pump(const Duration(milliseconds: 1500));
    x.u.heard('who owes me');
    await t.pump(const Duration(milliseconds: 600));
    expect(x.closed, [1]);
    x.u.heard('', last: true);
    await t.pump();
    expect(x.got, ['who owes me']);
  });

  testWidgets('when the phone closes the microphone itself, the words so far count if no last version comes', (t) async {
    final x = begin();
    x.u.heard('show me the invoices');
    x.u.closing();
    await t.pump(const Duration(milliseconds: 600));
    expect(x.got, isEmpty);
    await t.pump(const Duration(milliseconds: 200));
    expect(x.got, ['show me the invoices']);
    expect(x.closed, isEmpty);
    x.u.heard('something later', last: true);
    await t.pump();
    expect(x.got, ['show me the invoices']);
  });

  test('South African English is asked for only when the phone is in English and has it', () {
    expect(languageFor('en_ZA', phoneLanguage: 'en', available: ['en_US', 'en_ZA']), 'en_ZA');
    expect(languageFor('en_ZA', phoneLanguage: 'en', available: ['en-US', 'en-ZA']), 'en-ZA');
    expect(languageFor('en_ZA', phoneLanguage: 'en', available: ['en_US']), isNull);
    expect(languageFor('en_ZA', phoneLanguage: 'af', available: ['af_ZA', 'en_ZA']), isNull);
  });
}
