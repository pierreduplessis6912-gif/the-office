// Turns the words a person says to the margin dial into the margin they mean: "make it 30 percent", "add five points", "take it down to 25", "match the quote". Only the NUMBER the person asked for is worked out here (and a
// step up or down from the dial's own value); every price still comes from the engine. A phrase that names no number, or a number the dial cannot show, gives a plain answer instead of a guess.

const double spokenMarginMax = 60;

class SpokenMargin {
  final double? margin; // the margin to set, when one could be understood
  final String? say; // what to tell the person when it could not
  const SpokenMargin.set(double this.margin) : say = null;
  const SpokenMargin.cannot(String this.say) : margin = null;
}

const Map<String, int> _ones = <String, int>{
  'zero': 0, 'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10, 'eleven': 11, 'twelve': 12, 'thirteen': 13, 'fourteen': 14, 'fifteen': 15, 'sixteen': 16, 'seventeen': 17, 'eighteen': 18, 'nineteen': 19,
};
const Map<String, int> _tens = <String, int>{'twenty': 20, 'thirty': 30, 'forty': 40, 'fifty': 50, 'sixty': 60, 'seventy': 70, 'eighty': 80, 'ninety': 90};

/// The first number in the words: digits ("37.5", "37 point 5") or number words ("thirty five"). Null when there is none.
double? _numberIn(List<String> words) {
  for (var i = 0; i < words.length; i++) {
    final w = words[i];
    final digits = double.tryParse(w);
    if (digits != null) {
      if (i + 2 < words.length && words[i + 1] == 'point') {
        final tenth = int.tryParse(words[i + 2]) ?? _ones[words[i + 2]];
        if (tenth != null && tenth >= 0 && tenth <= 9) return digits + tenth / 10;
      }
      return digits;
    }
    int? base = _tens[w];
    if (base != null) {
      if (i + 1 < words.length && _ones.containsKey(words[i + 1]) && _ones[words[i + 1]]! >= 1 && _ones[words[i + 1]]! <= 9) base += _ones[words[i + 1]]!;
      return base.toDouble();
    }
    final one = _ones[w];
    if (one != null) {
      if (i + 2 < words.length && words[i + 1] == 'point') {
        final tenth = int.tryParse(words[i + 2]) ?? _ones[words[i + 2]];
        if (tenth != null && tenth >= 0 && tenth <= 9) return one + tenth / 10;
      }
      return one.toDouble();
    }
  }
  return null;
}

bool _has(String text, List<String> any) => any.any((p) => text.contains(p));

/// [current] is where the dial is now; [quoted] is the margin the quote was made at (null when unknown).
SpokenMargin understandMargin(String spoken, {required double current, required double? quoted}) {
  final text = spoken.toLowerCase().replaceAll('%', ' percent').replaceAll(RegExp(r'[^a-z0-9. ]'), ' ').replaceAll(RegExp(r'\s+'), ' ').trim();
  if (text.isEmpty) return const SpokenMargin.cannot('I did not hear anything.');
  if (_has(text, <String>['match the quote', 'back to the quote', 'as quoted', 'same as the quote', 'same as quoted', 'original margin', 'quoted margin', 'carry the margin', 'back to the original'])) {
    if (quoted == null) return const SpokenMargin.cannot('There is no quoted margin to go back to.');
    return SpokenMargin.set((quoted * 10).round() / 10); // the engine takes tenths of a percent
  }
  final words = text.split(' ');
  final n = _numberIn(words);
  if (n == null) return const SpokenMargin.cannot('I did not catch a margin. Try "make it 30 percent".');
  final up = _has(text, <String>['add', 'up', 'raise', 'increase', 'more', 'plus', 'higher', 'bump']);
  final down = _has(text, <String>['down', 'lower', 'less', 'minus', 'reduce', 'take off', 'drop by', 'knock', 'cut by', 'subtract']);
  final to = RegExp(r'\bto\b').hasMatch(text);
  final target = ((up && !to ? current + n : down && !to ? current - n : n) * 2).round() / 2; // the dial moves in half points
  if (target < 0) return const SpokenMargin.cannot('That would take the margin below nothing.');
  if (target > spokenMarginMax) return const SpokenMargin.cannot('The dial goes up to 60 percent.');
  return SpokenMargin.set(target);
}
