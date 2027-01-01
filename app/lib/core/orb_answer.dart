// What the small orb shows for a page: the questions it offers there, and the answer to one, drawn as figures each with the records behind it (docs/decisions/orb-conversational-bi.md, "The answer contract"). Plain data: no network, no widgets. Every figure here came from the engine's result; nothing is worked out in the app.
import 'package:flutter/widgets.dart' show Widget;

import '../data/approvable.dart';

class OrbQuestion {
  final String id;
  final String label;

  /// The sentence a tap submits: the same endpoint a typed or spoken sentence goes to.
  final String sentence;
  const OrbQuestion(this.id, this.label, [String? sentence]) : sentence = sentence ?? label;
}

/// One line of an answer. [sources] are the records behind it, shown when the line is opened.
class AnswerRow {
  final String label;
  final String value;
  final List<AnswerRow> sources;

  /// The record this line is about, when it has a page: what kind it is and its number. A tap opens it.
  final ({String kind, int id})? open;
  const AnswerRow(this.label, this.value, {this.sources = const <AnswerRow>[], this.open});
}

/// One way of looking at the same thing (for margin: materials only, or with labour). The owner picks between views.
class AnswerView {
  final String label;
  final String headline;
  final List<AnswerRow> rows;
  const AnswerView(this.label, this.headline, this.rows);
}

/// A message written for somebody else (a reminder to a customer): shown on a card to check and change, and sent only by the person, from their own phone. [record] is the paper a link to it may go with ("document/6"); [print] is a page without a link of its own (a statement), which goes along as a PDF.
class OrbLetter {
  const OrbLetter({required this.to, required this.message, this.phone, this.email, this.subject, this.record, this.print});
  final String to, message;
  final String? phone, email, subject, record, print;
}

/// A page the person asked to have opened: a room or a list by its key (worker/src/engine/page-keys.ts OPENS), or one record.
class OrbGo {
  const OrbGo.room(String this.room, this.title) : record = null, quote = null, insight = null;
  const OrbGo.record(({String kind, int id}) this.record, this.title) : room = null, quote = null, insight = null;

  /// A quote that was said, for the page it is worked on: what to put there, as the engine placed it (data/quote_said.dart reads it).
  const OrbGo.quote(Object this.quote, this.title) : room = null, record = null, insight = null;

  /// A question about the business, for the page that shows it (data/insight.dart InsightAsk).
  const OrbGo.insight(Object this.insight, this.title) : room = null, record = null, quote = null;
  final Object? insight;
  final String? room;
  final Object? quote;
  final ({String kind, int id})? record;
  final String title;
}

/// The page for it, or null when this app has none.
typedef GoDoor = Widget? Function(OrbGo go);

/// Hands a letter on as it now reads: to WhatsApp, or to the clipboard. Answers with what happened, in words.
enum SendBy { whatsapp, email, copy }

typedef SendLetter = Future<String> Function(OrbLetter letter, String message, SendBy by);

/// Several fit a name that was said ("Which one do you mean?"): who they are, and the way to go on with what was asked for ([go], put in by the asker). [canBeNew]: it may also be somebody who is not on the books yet.
class OrbWhich {
  const OrbWhich({required this.name, required this.options, required this.canBeNew, required this.token, this.go});
  final String name;
  final List<({int id, String name, String hint})> options;
  final bool canBeNew;

  /// The question as the engine gave it, sent back with the answer.
  final Map<String, Object?> token;
  final Future<OrbAnswer?> Function({int? id, String? newName})? go;
  OrbWhich going(Future<OrbAnswer?> Function({int? id, String? newName}) go) => OrbWhich(name: name, options: options, canBeNew: canBeNew, token: token, go: go);
}

class OrbAnswer {
  final String title;

  /// A question back: tapping one of these finishes what was asked for.
  final OrbWhich? which;
  final List<AnswerView> views;

  /// Plain statements the answer must carry, such as what was not factored in or what was left out.
  final List<String> notes;

  /// What the engine used to answer (its capability id), kept only to say "the last answer was this" with the next sentence so a follow-up can be read. Never shown, never stored.
  final String? capability;
  /// The line under the answer when it must say something other than "facts from your records, nothing recorded" (a conversation's words, a word added to the glossary, a change waiting for approval).
  final String? footer;

  /// The numbers of the changes this answer holds for approval.
  final List<int> held;

  /// The words that still belong beside the approval cards once those are drawn ([notes] also says in words what waits, for a place that draws no card).
  final List<String> beside;

  /// The held changes, ready to be decided right here; put in by the asker, which knows the engine.
  final List<Approvable> approvals;

  /// The answer in The Office's own sentence, said first and largest; the figures under it are what it rests on. Also the first of [notes].
  final String? words;

  /// What the engine can print of this answer (a statement), as print_button.dart asks for it; [printWords] is what the button says.
  final String? print;
  final String? printWords;

  /// The message this answer wrote, for the person to send.
  final OrbLetter? letter;

  /// This answer as a paper to send to the person it is about (a statement): offered under it, never in place of it.
  final OrbLetter? paper;

  /// The page this answer is: it is opened at once instead of being read.
  final OrbGo? go;

  /// Where this answer can be seen and worked with: offered under it, never opened by itself.
  final OrbGo? see;

  /// Places in this answer that can be opened on the map, by a tap.
  final List<({String label, Uri url})> maps;

  /// The page itself did what was said and shows it: the orb steps back, and only says it aloud to somebody who spoke.
  final bool onPage;
  /// The weather, as the engine gave it, to be drawn as days (data/weather.dart).
  final Map<String, Object?>? weather;
  const OrbAnswer(this.title, this.views, this.notes, {this.weather, this.which, this.words, this.letter, this.paper, this.go, this.see, this.onPage = false, this.maps = const <({String label, Uri url})>[], this.print, this.printWords, this.capability, this.footer, this.held = const <int>[], this.beside = const <String>[], this.approvals = const <Approvable>[]});

  OrbAnswer copyWith({OrbWhich? which, String? capability, List<Approvable>? approvals, List<String>? notes, String? words}) =>
      OrbAnswer(title, views, notes ?? this.notes, weather: weather, which: which ?? this.which, words: words ?? this.words, letter: letter, paper: paper, go: go, see: see, onPage: onPage, maps: maps, print: print, printWords: printWords, capability: capability ?? this.capability, footer: footer, held: held, beside: beside, approvals: approvals ?? this.approvals);
}

/// A sentence asked from the page the orb is on (tapped, typed, later spoken), with the capability that answered the last question here if it was a moment ago: the answer drawn, or null when it could not be read.
typedef OrbAsk = Future<OrbAnswer?> Function(String sentence, String? previous);
