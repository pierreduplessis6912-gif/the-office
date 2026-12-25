// The orb without signal, and which of the phone's voices speaks (docs/decisions/orb-hearing.md, sections 3 and 5). His phone, 2026-12-25, in flight mode: "The orb keeps saying i did not catch that".
import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/best_voice.dart';
import 'package:the_office/data/no_signal.dart';
import 'package:the_office/data/sent_once.dart';
import 'package:the_office/data/speech_input.dart';
import 'package:the_office/features/orb_loop/embers.dart';
import 'package:the_office/features/orb_loop/loop_controller.dart';
import 'package:the_office/features/orb_loop/thinking_view.dart';

class _Deaf implements SpeechInput {
  @override
  Future<String?> listen() async => throw const NoSignalToHear();
  @override
  Future<void> stop() async {}
}

void main() {
  test('no signal is only said when the phone cannot find the address at once', () async {
    expect(await noSignal('x.example', find: (_) async => throw const SocketException('Failed host lookup')), isTrue);
    expect(await noSignal('x.example', find: (_) async => <Object>[]), isFalse);
    expect(await noSignal('x.example', find: (_) => Completer<Object>().future), isFalse, reason: 'slow is not gone');
    expect(await noSignal(''), isFalse);
  });

  test('silence is not mistaken for a fault', () {
    expect(nobodySpoke('error_no_match'), isTrue);
    expect(nobodySpoke('error_speech_timeout'), isTrue);
    expect(nobodySpoke('error_network'), isFalse);
    expect(networkFault('error_network_timeout'), isTrue);
    expect(offlineLanguages('en_ZA', phoneLanguage: 'en'), <String?>['en_ZA', null, 'en_US']);
    expect(offlineLanguages(null, phoneLanguage: 'af'), <String?>[null]);
  });

  test('without signal the orb says so, and typed words are kept to send again', () async {
    var signal = false;
    final sent = <String>[];
    final c = LoopController(loadEmbers: () async => const <EmberCount>[], speech: _Deaf(), ask: (s, _) async {
      sent.add(s);
      if (!signal) throw const NoAnswer(maybe: false);
      return null;
    });
    await c.speak();
    expect(c.phase, LoopPhase.unclear);
    expect(c.deaf, isTrue);
    expect(c.why, isNull);
    await c.type('who owes me money');
    expect(c.deaf, isFalse);
    expect(c.lost, isTrue);
    expect(c.heard, 'who owes me money');
    signal = true;
    await c.sendAgain();
    expect(sent, <String>['who owes me money', 'who owes me money']);
    c.dispose();
  });

  testWidgets('the screen gives a place to type instead of "I did not catch that"', (t) async {
    String? typed;
    await t.pumpWidget(MaterialApp(home: Scaffold(body: UnclearView(canSpeak: true, onTryAgain: () {}, onBack: () {}, onType: (s) => typed = s))));
    expect(find.textContaining('There is no signal'), findsOneWidget);
    expect(find.textContaining('did not catch'), findsNothing);
    await t.enterText(find.byKey(const Key('no-signal-type')), 'who owes me money');
    await t.testTextInput.receiveAction(TextInputAction.send);
    expect(typed, 'who owes me money');
  });

  test('the best installed voice speaks, and none that sends the words away', () {
    Map<String, String> v(String name, String locale, String quality, {String net = '0', String features = ''}) => <String, String>{'name': name, 'locale': locale, 'quality': quality, 'network_required': net, 'features': features};
    expect(bestVoice(<Object?>[v('plain', 'en-ZA', 'normal'), v('good', 'en-GB', 'high'), v('cloud', 'en-GB', 'very high', net: '1'), v('absent', 'en-GB', 'very high', features: 'notInstalled')])!['name'], 'good');
    expect(bestVoice(<Object?>[v('gb', 'en-GB', 'high'), v('za', 'en-ZA', 'high')])!['name'], 'za');
    expect(bestVoice(<Object?>[v('af', 'af-ZA', 'high'), 'nonsense']), isNull);
  });
}
