// What the small orb shows for a page: the questions it offers there, and the answer to one, drawn as figures each with the records behind it (docs/decisions/orb-conversational-bi.md, "The answer contract"). Plain data: no network, no widgets. Every figure here came from the engine's result; nothing is worked out in the app.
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
  const AnswerRow(this.label, this.value, {this.sources = const <AnswerRow>[]});
}

/// One way of looking at the same thing (for margin: materials only, or with labour). The owner picks between views.
class AnswerView {
  final String label;
  final String headline;
  final List<AnswerRow> rows;
  const AnswerView(this.label, this.headline, this.rows);
}

class OrbAnswer {
  final String title;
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
  const OrbAnswer(this.title, this.views, this.notes, {this.capability, this.footer, this.held = const <int>[], this.beside = const <String>[], this.approvals = const <Approvable>[]});

  OrbAnswer copyWith({String? capability, List<Approvable>? approvals}) =>
      OrbAnswer(title, views, notes, capability: capability ?? this.capability, footer: footer, held: held, beside: beside, approvals: approvals ?? this.approvals);
}

/// A sentence asked from the page the orb is on (tapped, typed, later spoken), with the capability that answered the last question here if it was a moment ago: the answer drawn, or null when it could not be read.
typedef OrbAsk = Future<OrbAnswer?> Function(String sentence, String? previous);
