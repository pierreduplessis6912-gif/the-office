import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/orb_answer.dart';
import 'package:the_office/data/speech_input.dart';
import 'package:the_office/engine/assistant_model.dart' show AttentionEntry;
import 'package:the_office/features/orb_loop/embers.dart';
import 'package:the_office/features/orb_loop/loop_controller.dart';

class FakeSpeech implements SpeechInput {
  FakeSpeech(this.words);
  String? words;
  Completer<String?>? gate;
  int stops = 0;
  @override
  Future<String?> listen() => gate != null ? gate!.future : Future.value(words);
  @override
  Future<void> stop() async {
    stops++;
    if (gate != null && !gate!.isCompleted) gate!.complete(words);
  }
}

AttentionEntry item(String kind) => AttentionEntry(kind: kind, title: kind, detail: '');
const answerA = OrbAnswer('Margin on Hall', <AnswerView>[], <String>['x'], capability: 'reports.margin');

void main() {
  test('embers: the engine kinds decide which light, and approvals have their own count', () {
    final e = embersFrom(held: 2, attention: [item('invoice_late'), item('bill_overdue'), item('job_snag'), item('message_unmatched'), item('stock_low')]);
    expect(e.map((x) => x.kind), EmberKind.values);
    expect(e.map((x) => x.count), [2, 2, 1, 0, 1]);
    expect(embersFrom(held: 0, attention: [item('reminder_due')], todo: 4).map((x) => x.count), [0, 0, 0, 4, 0]);
    expect(e.where((x) => x.kind != EmberKind.todo).every((x) => x.lit), isTrue);
    final none = embersFrom(held: 0, attention: [item('stock_low')]);
    expect(none.any((x) => x.lit), isFalse);
    expect(itemsFor(EmberKind.money, [item('invoice_late'), item('job_snag')]).single.kind, 'invoice_late');
    // "is the work done?" is about a job, so it is under Jobs; "order the material" has no job yet, so it stays with the money
    const work = AttentionEntry(kind: 'quote_won', title: 'Koos: is the work done?', detail: '', jobId: 4);
    expect(itemsFor(EmberKind.jobs, [work, item('quote_won')]), [work]);
    expect(itemsFor(EmberKind.money, [work, item('quote_won')]).single.jobId, isNull);
  });

  test('speaking goes listening, thinking, answer, and a follow-up carries the last capability', () async {
    final asked = <String?>[];
    final c = LoopController(loadEmbers: () async => const [], speech: FakeSpeech('margin on invoice 17'), ask: (s, prev) async {
      asked.add(prev);
      return answerA;
    });
    final phases = <LoopPhase>[];
    c.addListener(() => phases.add(c.phase));
    await c.speak();
    expect(phases, [LoopPhase.listening, LoopPhase.thinking, LoopPhase.answer]);
    expect(c.heard, 'margin on invoice 17');
    expect(c.answer, answerA);
    await c.type('and against my usual?');
    expect(asked, [null, 'reports.margin']);
  });

  test('nothing heard, or an unreadable reply, says so and answers nothing', () async {
    final quiet = LoopController(loadEmbers: () async => const [], speech: FakeSpeech(null), ask: (s, p) async => answerA);
    await quiet.speak();
    expect(quiet.phase, LoopPhase.unclear);
    final lost = LoopController(loadEmbers: () async => const [], ask: (s, p) async => null);
    await lost.type('hello');
    expect(lost.phase, LoopPhase.unclear);
    final boom = LoopController(loadEmbers: () async => const [], ask: (s, p) async => throw StateError('down'));
    await boom.type('hello');
    expect(boom.phase, LoopPhase.unclear);
  });

  test('tapping while listening ends the listening; going back drops a late reply', () async {
    final speech = FakeSpeech('hello')..gate = Completer<String?>();
    final slow = Completer<OrbAnswer?>();
    final c = LoopController(loadEmbers: () async => const [], speech: speech, ask: (s, p) => slow.future);
    final first = c.speak();
    expect(c.phase, LoopPhase.listening);
    await c.speak();
    expect(speech.stops, 1);
    await Future<void>.delayed(Duration.zero);
    expect(c.phase, LoopPhase.thinking);
    c.rest();
    slow.complete(answerA);
    await first;
    await Future<void>.delayed(Duration.zero);
    expect(c.phase, LoopPhase.resting);
    expect(c.answer, isNull);
  });

  test('a failed ember read leaves the lights as they were', () async {
    var fail = false;
    final c = LoopController(loadEmbers: () async => fail ? throw StateError('x') : [const EmberCount(EmberKind.approve, 3)], ask: (s, p) async => null);
    await c.refresh();
    fail = true;
    await c.refresh();
    expect(c.embers.single.count, 3);
  });

  test('without a microphone there is nothing to speak into', () async {
    final c = LoopController(loadEmbers: () async => const [], ask: (s, p) async => null);
    expect(c.canSpeak, isFalse);
    await c.speak();
    expect(c.phase, LoopPhase.resting);
  });
}
