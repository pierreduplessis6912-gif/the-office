// What is said aloud of an answer: The Office's own sentence, or the one figure it came to. Everything said is already on the screen; the lines under it stay there to be read (docs/decisions/orb-hearing.md).
import 'orb_answer.dart';

const int _most = 420;

String spokenAnswer(OrbAnswer a) {
  final letter = a.letter;
  if (a.approvals.isNotEmpty) return forEar('${a.beside.isEmpty ? '' : '${_stop(a.beside.first)} '}It is on the screen for you to check and approve.');
  if (letter != null) return forEar('The message to ${letter.to} is on the screen. Check it, then send it.');
  final view = a.views.isEmpty ? null : a.views.first;
  final said = a.words ?? (view == null ? (a.notes.isEmpty ? a.title : a.notes.first) : '${a.title}: ${view.headline}');
  return _short(forEar(said));
}

/// The person has to look and tap: a decision or a message to send. Voice mode then waits for a tap; it never listens for a yes.
bool needsATap(OrbAnswer a) => a.approvals.isNotEmpty || a.held.isNotEmpty || a.letter != null;

String _stop(String s) => RegExp(r'[.!?]$').hasMatch(s.trim()) ? s.trim() : '${s.trim()}.';

String _short(String s) {
  if (s.length <= _most) return s;
  final cut = s.lastIndexOf(RegExp(r'[.!?] '), _most);
  return '${cut > 80 ? s.substring(0, cut + 1) : '${s.substring(0, s.lastIndexOf(' ', _most))}.'} The rest is on the screen.';
}

final RegExp _money = RegExp(r'(?<![A-Za-z0-9])(-\s?)?R\s?(\d{1,3}(?:[ ,\u00a0\u202f]\d{3})+|\d+)(?:\.(\d{2}))?(?!\d)');

/// Written words made fit to be heard: "R45,522.50" is said as "45522 rand 50", "#56" as "number 56".
String forEar(String written) => written
    .replaceAllMapped(_money, (m) {
      final cents = m.group(3);
      return '${m.group(1) == null ? '' : 'minus '}${m.group(2)!.replaceAll(RegExp(r'\D'), '')} rand${cents == null || cents == '00' ? '' : ' ${int.parse(cents)}'}';
    })
    .replaceAllMapped(RegExp(r'#\s?(\d+)'), (m) => 'number ${m.group(1)}')
    .replaceAll('m²', ' square metres')
    .replaceAll(RegExp(r'[“”"*_]'), '')
    .replaceAll(RegExp(r'\s+'), ' ')
    .trim();

/// "That's all", "stop", "thanks": the end of the talk, never a question for the records.
bool endsTheTalk(String words) => RegExp(r"^(?:(?:no|ok|okay|thanks|thank you|stop|stop listening|that'?s (?:all|it)|that is (?:all|it)|nothing else|enough|bye|goodbye|we'?re done|i'?m done)[\s,.!]*)+$", caseSensitive: false).hasMatch(words.trim()) && !RegExp(r'^(?:no|ok|okay)[\s,.!]*$', caseSensitive: false).hasMatch(words.trim());
