// WHEN THE OFFICE MAY SPEAK UNASKED (docs/decisions/engine-onboarding.md, "The persistent orb"): rarely, only with something concrete, never during input, and a dismissal is remembered. The rules live HERE, in one place, as plain code with no widgets, so they can be tested without a screen.
// Anything unprompted is an ember on the orb (it brightens; it never opens a dialog or a bubble) and, when the owner taps the orb, one line naming its evidence. The orb always answers when asked, whatever this says.
import 'package:flutter/foundation.dart';

/// One unprompted item: what kind it is (for dismissal memory) and the evidence it names.
class Ember {
  const Ember({required this.kind, required this.evidence});
  final String kind;
  final String evidence;
}

class UnpromptedGate {
  UnpromptedGate({this.maxPerDay = 2, this.minGap = const Duration(hours: 4), this.dismissalsToMute = 2});
  final int maxPerDay;
  final Duration minGap;
  final int dismissalsToMute;
  bool switchedOff = false;
  final List<DateTime> _shown = <DateTime>[];
  final Map<String, int> _dismissed = <String, int>{};

  bool mutedKind(String kind) => (_dismissed[kind] ?? 0) >= dismissalsToMute;

  /// May this item be shown now? Not while the owner is typing or a form is open, not when switched off, not for a kind dismissed twice, not within the gap since the last, not past the daily cap.
  bool allow(Ember e, DateTime now, {required bool inputOpen}) {
    if (switchedOff || inputOpen || mutedKind(e.kind) || e.evidence.trim().isEmpty) return false;
    if (_shown.isNotEmpty && now.difference(_shown.last) < minGap) return false;
    final today = _shown.where((t) => t.year == now.year && t.month == now.month && t.day == now.day).length;
    return today < maxPerDay;
  }

  void shown(DateTime now) => _shown.add(now);
  void dismissed(String kind) => _dismissed[kind] = (_dismissed[kind] ?? 0) + 1;
  /// Asking for the item again (opening the morning note, say) clears the memory for that kind: "stops until asked".
  void asked(String kind) => _dismissed.remove(kind);
}

/// The one place an ember is offered; the orb listens. Offering never shows anything by itself: the orb asks the gate.
class EmberHub extends ChangeNotifier {
  EmberHub({UnpromptedGate? gate}) : gate = gate ?? UnpromptedGate();
  static final EmberHub instance = EmberHub();
  final UnpromptedGate gate;
  Ember? _offered;
  Ember? get offered => _offered;

  void offer(Ember e) {
    _offered = e;
    notifyListeners();
  }

  void clear() {
    if (_offered == null) return;
    _offered = null;
    notifyListeners();
  }
}
