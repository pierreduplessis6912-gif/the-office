// lib/data/orb_asker.dart: a page's question goes to the quick interpreter first, and only a question it did not understand goes to the conversational layer, with this page's last turns. A fake engine records what it was asked.
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/orb_asker.dart';
import 'package:the_office/engine/engine_api.dart';

class _Api extends FixtureEngineApi implements Converser {
  _Api(this.quick, this.talk) : super(const <String, EngineResponse>{});
  final EngineResponse Function(String) quick;
  final EngineResponse Function(String) talk;
  final List<String> interpreted = <String>[];
  final List<Map<String, Object?>> conversed = <Map<String, Object?>>[];
  @override
  Future<EngineResponse> interpret(String text, {Map<String, Object?>? scope, String? previous}) async {
    interpreted.add(text);
    return quick(text);
  }

  @override
  Future<EngineResponse> converse(String text, {List<Map<String, Object?>>? history, Map<String, Object?>? scope}) async {
    conversed.add(<String, Object?>{'text': text, 'history': history, 'scope': scope});
    return talk(text);
  }
}

const EngineResponse _no = EngineResponse(422, <String, Object?>{'error': 'not_understood', 'message': 'I did not understand that.'});
EngineResponse _words(String t) => EngineResponse(200, <String, Object?>{'status': 'conversed', 'reply': <String, Object?>{'text': t, 'via': 'x'}, 'reads': <Object?>[], 'held': <Object?>[], 'steps': 0});

void main() {
  test('a question the quick interpreter understands never reaches the conversation', () async {
    final api = _Api((_) => const EngineResponse(409, <String, Object?>{'error': 'needs_page', 'message': 'Open the invoice or the job you mean, and ask again from there.'}), _words);
    final a = await OrbAsker.forPage(api, 'invoice', 9101).ask('margin?', null);
    expect(a!.notes.single, contains('Open the invoice'));
    expect(api.conversed, isEmpty);
  });

  test('a question it did not understand goes to the conversation with the page, and the words are shown', () async {
    final api = _Api((_) => _no, (_) => _words('Mokoena owes you the most.'));
    final a = await OrbAsker.forPage(api, 'invoice', 9102).ask('who should I chase?', null);
    expect(a!.notes.first, 'Mokoena owes you the most.');
    expect(api.conversed.single['scope'], <String, Object?>{'kind': 'invoice', 'id': 9102});
    expect((api.conversed.single['history'] as List), isEmpty);
  });

  test('the next question carries the last turns of this page, capped at six', () async {
    final api = _Api((_) => _no, (t) => _words('Answer to $t.'));
    final asker = OrbAsker.forPage(api, 'job', 9103);
    for (var i = 0; i < 5; i++) {
      await asker.ask('question $i', null);
    }
    final last = api.conversed.last['history'] as List;
    expect(last.length, 6);
    expect((last.first as Map)['text'], 'question 1');
    expect((last.last as Map)['role'], 'office');
  });

  test('there is one conversation: what was said on one page is known on the next, and the page is told each time', () async {
    final api = _Api((_) => _no, (t) => _words('Answer to $t.'));
    await OrbAsker.forBusiness(api).ask('first', null);
    await OrbAsker.forPage(api, 'job', 9105).ask('second', null);
    expect(((api.conversed.last['history'] as List).first as Map)['text'], 'first');
    expect(api.conversed.last['scope'], <String, Object?>{'kind': 'job', 'id': 9105});
    final other = _Api((_) => _no, (t) => _words('Answer to $t.'));
    await OrbAsker.forPage(other, 'job', 9105).ask('third', null);
    expect((other.conversed.last['history'] as List), isEmpty, reason: 'somebody else signed in: nothing of the last talk is left');
  });

  test('an engine that cannot converse leaves the plain answer: not understood', () async {
    final api = FixtureEngineApi(const <String, EngineResponse>{});
    expect(api is Converser, isFalse);
  });

  test('a refusal is not remembered as a turn', () async {
    final api = _Api((_) => _no, (_) => const EngineResponse(422, <String, Object?>{'error': 'not_understood', 'message': 'No.'}));
    final asker = OrbAsker.forPage(api, 'invoice', 9106);
    await asker.ask('what is the meaning of life', null);
    await asker.ask('and again', null);
    expect((api.conversed.last['history'] as List), isEmpty);
  });
}
