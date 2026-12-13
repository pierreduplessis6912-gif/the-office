// What the small orb shows for a page: the questions it offers there, and the answer to one, drawn as figures each with the records behind it (docs/decisions/orb-conversational-bi.md, "The answer contract"). Plain data: no network, no widgets. Every figure here came from the engine's result; nothing is worked out in the app.
class OrbQuestion {
  final String id;
  final String label;
  const OrbQuestion(this.id, this.label);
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
  const OrbAnswer(this.title, this.views, this.notes);
}

/// Asked of the page the orb is about: answer one of its questions, or null when the answer could not be read.
typedef OrbAsk = Future<OrbAnswer?> Function(String questionId);
