// Reads the engine's answer to a sentence asked from a page (POST /engine/interpret with the page's scope) into what the orb draws. Pinned by app/test/orb_reply_test.dart. The margin answer is drawn as figures with their sources; any other answer is shown as the engine's own words; a refusal is said plainly. Nothing is worked out here and nothing is recorded.
import '../core/orb_answer.dart';
import 'business_answers.dart';
import 'insight.dart';
import 'margin_answer.dart';
import 'margin_history_answer.dart';
import 'reminders.dart';
import 'story_answers.dart';
import 'place_answer.dart';
import 'weather.dart' show weatherAnswer;

Map<String, Object?>? _map(Object? v) => v is Map<String, Object?> ? v : (v is Map ? v.cast<String, Object?>() : null);

OrbAnswer? parseOrbReply(int status, Object? body) {
  final a = _read(status, body);
  final u = _map(_map(body)?['understood']);
  final cap = u == null ? null : u['capability'];
  return a == null || cap is! String ? a : a.copyWith(capability: cap);
}

/// The engine's answer drawn, with the sentence it was put into said first when there is one: the figures under it are what it rests on.
OrbAnswer? _read(int status, Object? body) {
  final a = _drawn(status, body), told = _map(_map(body)?['told']), words = told == null ? null : told['text'];
  if (a == null || a.views.isEmpty || a.words != null || words is! String || words.trim().isEmpty) return a;
  return a.copyWith(words: words.trim(), notes: <String>[words.trim(), ...a.notes]);
}

OrbAnswer? _drawn(int status, Object? body) {
  final b = _map(body);
  if (b == null) return null;
  if (status == 409 && b['error'] == 'needs_page') return OrbAnswer('Open a page first', const <AnswerView>[], <String>['${b['message'] ?? 'Open the invoice or the job you mean, and ask again from there.'}']);
  if (status == 422 && b['error'] == 'not_understood') return OrbAnswer('Not understood', const <AnswerView>[], <String>['${b['message'] ?? 'I did not understand that. Nothing was done.'}']);
  // the engine's own reason is the answer ("There is no customer called Pierce. Did you mean Pierre's Plumbing?"): said, never hidden behind a number
  final why = b['message'];
  if (status != 200 && why is String && why.trim().isNotEmpty && const <String>['not_found', 'invalid_input', 'not_permitted', 'capability_unavailable'].contains(b['error'])) return OrbAnswer(b['error'] == 'not_found' ? 'Not found' : 'Not done', const <AnswerView>[], <String>[why.trim()]);
  if (status == 200 && b['status'] == 'held') {
    final m = b['message'];
    final id = b['actionId'];
    return OrbAnswer('Waiting for your approval', held: <int>[if (id is int) id], const <AnswerView>[], <String>[m is String && m.trim().isNotEmpty ? m.trim() : 'This is waiting for your approval.', 'Nothing is recorded until you approve it.'], footer: 'Approve it where your approvals wait, and it is recorded.');
  }
  if (status == 200 && b['status'] == 'quote' && b['quote'] is Map) return OrbAnswer('The quote', const <AnswerView>[], const <String>['Here it is, to look over.'], go: OrbGo.quote(b['quote']! as Map, 'the quote'));
  if (status != 200 || b['status'] != 'ok') return null;
  final understood = _map(b['understood']);
  final r = _map(b['result']);
  if ((understood != null && understood['capability'] == 'reports.margin_history') || (r != null && r['measure'] == 'job_margin_history')) return parseMarginHistory(status, body);
  if ((understood != null && understood['capability'] == 'reports.margin') || (r != null && r['measure'] == 'job_margin')) return parseMargin(status, body);
  final cap = understood == null ? null : understood['capability'];
  if (r != null && (r['measure'] == 'reminders_added' || r['measure'] == 'reminders')) {
    final said = parseReminderAnswer(r, DateTime.now());
    if (said != null) return said;
  }
  if (parseAsked(b, r) case final OrbAnswer asked) return asked;
  if (r != null && r['measure'] == 'place') return parsePlaces(r);
  if (r != null && r['measure'] == 'weather') return weatherAnswer(r);
  if (r != null) {
    final story = parseWhich(cap, r) ?? insightForOrb(r) ?? parseStory(cap, r);
    if (story != null) return story;
    switch (cap) {
      case 'reports.aged_receivables': return parseAged(r, owed: true);
      case 'reports.aged_payables': return parseAged(r, owed: false);
      case 'reports.job_profit': return parseJobProfit(r);
      case 'reports.change': return parseChange(r);
      case 'reports.monthly': return parseMonthly(r);
    }
  }
  final told = _map(b['told']);
  final words = told == null ? null : told['text'];
  if (words is String && words.trim().isNotEmpty) return OrbAnswer('The Office', const <AnswerView>[], <String>[words]);
  return OrbAnswer('Answer', const <AnswerView>[], const <String>['The engine has answered, but this screen cannot draw that kind of answer yet. Nothing has been recorded.']);
}

/// Reads the engine's answer to a question the quick interpreter did not take as one read (POST /engine/converse): the words the model wrote, if the engine's guard let them through, with the figures of every read it made drawn beside them, and a change it asked for said to be waiting for approval. Words are never shown INSTEAD of the figures.
OrbAnswer? parseConverseReply(int status, Object? body) {
  final b = _map(body);
  if (b == null) return null;
  if (status == 422) return OrbAnswer('Not understood', const <AnswerView>[], <String>['${b['message'] ?? 'I did not understand that. Nothing was done.'}']);
  if (status == 503) return OrbAnswer('Try again', const <AnswerView>[], <String>['${b['message'] ?? 'I could not think that through just now. Please try again.'}']);
  if (status != 200 || b['status'] != 'conversed') return null;
  final views = <AnswerView>[];
  final notes = <String>[];
  final drawn = <String>[];
  String? cap, print, printWords, kept;
  OrbLetter? letter, paper;
  OrbGo? see;
  Map<String, Object?>? weather;
  final maps = <({String label, Uri url})>[], places = <String>[];
  final reply = _map(b['reply']);
  final words = reply == null ? null : reply['text'];
  final hasWords = words is String && words.trim().isNotEmpty;
  if (hasWords) notes.add(words.trim());
  final reads = b['reads'];
  for (final r in reads is List ? reads : const <Object?>[]) {
    final m = _map(r);
    final c = m == null ? null : m['capability'];
    if (m == null || c is! String) continue;
    final a = _read(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': c}, 'result': m['result']});
    if (a?.go != null) return a;   // a page was asked for: it is opened, and nothing else is said
    if (a != null && a.title == 'Where it is') {
      maps.addAll(a.maps);
      places.add(a.words!);
    }
    if (a?.weather != null) {
      weather = a!.weather;
      see = a.see;
      kept = a.footer;
    }
    if (a == null || a.views.isEmpty) continue;
    views.addAll(a.views);
    print = a.print ?? print;
    letter = a.letter ?? letter;
    paper = a.paper ?? paper;
    see = a.see ?? see;
    // what was put on the person's list, or a message to send, says so itself: never "nothing has been recorded"
    if (a.letter != null || _map(m['result'])?['measure'] == 'reminders_added') kept = a.footer;
    printWords = a.printWords ?? printWords;
    drawn.addAll(a.notes.where((n) => !notes.contains(n) && !drawn.contains(n)));
    cap = c;
  }
  notes.addAll(drawn);
  if (!hasWords) notes.addAll(places);
  final beside = List<String>.of(notes);
  final ids = <int>[];
  final held = b['held'];
  for (final h in held is List ? held : const <Object?>[]) {
    final m = _map(h);
    if (m != null && m['actionId'] is int) ids.add(m['actionId'] as int);
    if (m != null && m['message'] is String) notes.add('Waiting for your approval, nothing is done yet: ${m['message']}');
  }
  final learnt = b['learnt'];
  for (final l in learnt is List ? learnt : const <Object?>[]) {
    final m = _map(l);
    if (m == null || m['term'] is! String) continue;
    notes.add(m['forgot'] == true ? 'Removed from your glossary: ${m['term']}.' : 'Added to your glossary: ${m['term']} means ${m['meaning']}.');
  }
  if (!hasWords && letter == null && places.isEmpty && views.isNotEmpty) notes.insert(0, 'I could not put that into words just now; these are the figures the engine gave.');
  if (notes.isEmpty && views.isEmpty) notes.add('I could not answer that from what I can look at. Nothing was done.');
  final said = learnt is List && learnt.isNotEmpty;
  final waiting = held is List && held.isNotEmpty;
  final footer = said
      ? 'Your glossary was updated. Nothing else has been recorded.'
      : waiting
          ? 'Nothing is done until you approve it.'
          : kept ?? 'The figures are from your records; the wording is The Office\'s reading of them. Nothing has been recorded.';
  return OrbAnswer('The Office', views, notes, weather: weather, words: hasWords && !waiting ? words.trim() : null, letter: letter, paper: paper, see: see, maps: maps, print: print, printWords: printWords, capability: cap, footer: footer, held: ids, beside: beside);
}
