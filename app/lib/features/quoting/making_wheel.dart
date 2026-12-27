// The margin wheel (docs/decisions/quote-page.md, "The wheel"): folded into what is kept until it is asked for, for the whole quote or for one line. It is there by itself when no margin was ever said, and on the first quote on this phone, so that nobody has to be told where it is.
part of 'making.dart';

extension MakingWheel on Making {
  Future<void> _meet() async {
    final k = keeper;
    if (k is! WheelMet || await (k as WheelMet).wheelMet() || _gone) return;
    newToWheel = wheelOpen = true;
    _show();
  }

  /// The one line the wheel turns, or null when it turns the whole quote.
  DraftRow? get about {
    final r = wheelFor == 'all' ? null : view?.row(wheelFor);
    return r != null && r.costed ? r : null;
  }

  double? get percent => turning ?? (about == null ? view?.marginPercent : about!.marginPercent);

  /// Nothing on the quote has a margin yet: the wheel is how it gets one, so it stays.
  bool get wheelNeeded => view?.wheel != null && view!.marginPercent == null;
  bool get wheelShown => view?.wheel != null && !locked && (wheelOpen || lineOnly || wheelNeeded);

  void openWheel([String? line]) {
    if (line != null && open != null && open != line) finish();
    if (line == null) wheelOpen = true;
    folded = false;
    final was = aimed;
    aimed = line;
    hush();
    was == line ? _show() : unawaited(ask());
  }

  void shutWheel() {
    final was = aimed;
    wheelOpen = false;
    aimed = null;
    if (newToWheel) {
      newToWheel = false;
      folded = true;
      final k = keeper;
      if (k is WheelMet) unawaited((k as WheelMet).meetWheel());
    }
    was == null ? _show() : unawaited(ask());
  }

  void turn(double v) {
    _seq++;   // an answer about where the wheel was must not pull it back
    turning = v;
    _show();
  }

  void letGo(double v) {
    final now = view, wheel = view?.wheel;
    if (now == null || wheel == null) return;
    _mark();
    final line = about;
    if (line == null) wheelOpen = true;   // the margin was just said: the wheel does not vanish from under the thumb
    quote.turn(now.rows.where((r) => wheel.keys.contains(r.key)), v);
    turning = v;
    _show();
    _changed(tell: (x) => marginSaid(x, line == null ? null : x.row(line.key)));
  }
}
