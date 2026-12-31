// Approve on the spot (docs/decisions/approval-cards.md, section 6): the full card with Approve, wherever the person is. A form or a page opens it as a sheet over itself ([sendAndDecide]); an answer to something said draws it in place
// ([ApprovalHere]). Nothing is recorded until Approve is tapped, and "Decide later" leaves it waiting under Approve on Home.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../data/approvable.dart';
import '../../data/held_card.dart';
import '../../data/sent_once.dart';
import '../../engine/engine_api.dart';
import '../../slice_model.dart' show parseProposal;
import '../office_theme.dart';
import '../orb_answer.dart' show OrbGo;
import '../page_scope.dart';
import 'card_lines.dart';
import 'drill_sheet.dart';
import 'lesson_offer.dart';

enum ApprovalChoice { approved, notDone, later }

const String keptForLater = 'Kept for later, under Approve on Home.';
const String sentToWait = 'Sent. It is waiting under Approve.';

class ApprovalHere extends StatefulWidget {
  const ApprovalHere({super.key, required this.approvable, this.card, this.no = 'Decline', this.onChoice, this.sheet = false, this.fallback = 'This is waiting under Approve.'});
  final Approvable approvable;

  /// The card when it was already read; otherwise it is read here.
  final HeldCard? card;

  /// The word for saying no: "Change it" over a form that still holds what was typed, "Decline" otherwise.
  final String no;

  /// Called when it is decided or left; without it the outcome is said in place.
  final ValueChanged<ApprovalChoice>? onChoice;

  /// In a sheet the lines scroll and the buttons stay in view, and "Decide later" closes it.
  final bool sheet;

  /// Said when this person cannot see the card (someone else approves it).
  final String fallback;

  @override
  State<ApprovalHere> createState() => _ApprovalHereState();
}

class _ApprovalHereState extends State<ApprovalHere> {
  late HeldCard? _card = widget.card;
  late bool _loading = widget.card == null;
  bool _working = false;

  /// A line of the card is open for correcting: Approve waits until it is saved or cancelled.
  bool _open = false;
  String? _note;
  String? _outcome;
  bool _approved = false;

  @override
  void initState() {
    super.initState();
    if (_loading) _read();
  }

  Future<void> _read() async {
    final c = await widget.approvable.card();
    if (!mounted) return;
    setState(() {
      _card = c;
      _loading = false;
    });
  }

  /// The card was changed by someone else since: show it as it stands now, beside the reason.
  Future<void> _again() async {
    final now = await widget.approvable.card();
    if (mounted && now != null) setState(() => _card = now);
  }

  Future<void> _decide({required bool approve}) async {
    if (_working) return;
    setState(() {
      _working = true;
      _note = null;
    });
    final out = await widget.approvable.decide(approve: approve, seen: _card?.seen);
    if (!mounted) return;
    setState(() {
      _working = false;
      if (out.ok) {
        _outcome = out.message;
        _approved = approve;
      } else {
        _note = out.message;
      }
    });
    if (!out.ok && approve && _card?.seen != null) await _again();
    if (out.ok) widget.onChoice?.call(approve ? ApprovalChoice.approved : ApprovalChoice.notDone);
  }

  /// The other road that was offered: this one is put away, and the quote page opens with everything on it.
  Future<void> _instead(Object quote, String title) async {
    final registry = PageScopeHost.of(context), page = registry?.house?.go?.call(OrbGo.quote(quote, title)), over = registry?.navigator;
    if (page == null || over == null) return;
    await _decide(approve: false);
    if (_note == null) unawaited(over.push(MaterialPageRoute<void>(builder: (_) => page)));
  }

  @override
  Widget build(BuildContext context) {
    const quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.4);
    if (_loading) return const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text('One moment…', style: quiet));
    final card = _card;
    if (card == null) return Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(widget.fallback, key: const Key('here-elsewhere'), style: quiet));
    final outcome = _outcome;
    if (outcome != null) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          Text(outcome, key: const Key('here-outcome'), style: const TextStyle(fontSize: 16, color: OfficeColors.ink)),
          if (_approved && !widget.sheet) LessonOffer(api: widget.approvable.api, actionId: widget.approvable.actionId),
        ]),
      );
    }
    final what = Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      DrillStory(card.title),
      CardLines(card: card, approvable: widget.approvable, enabled: !_working, onOpen: (v) => setState(() => _open = v), onCard: (c) => setState(() {
        _card = c;
        _note = null;
      })),
    ]);
    final buttons = Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (_note != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_note!, key: const Key('here-note'), style: const TextStyle(color: OfficeColors.care))),
      if (widget.sheet) for (final l in card.lines.where((l) => l.label == 'Total' || l.label == 'Option 2 total').take(2)) Padding(padding: const EdgeInsets.only(top: 10), child: Row(children: [Expanded(child: Text(l.label == 'Total' && card.lines.any((x) => x.label == 'Option 2 total') ? 'Option 1 total' : l.label, style: quiet)), Text(l.value, key: Key(l.label == 'Total' ? 'here-total' : 'here-total-2'), style: officeFigure(size: 22))])),   // what is approved is in view beside Approve, however long the card
      const SizedBox(height: 14),
      Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
        FilledButton(
          key: const Key('here-approve'),
          style: FilledButton.styleFrom(backgroundColor: OfficeColors.act, minimumSize: const Size(0, 52), padding: const EdgeInsets.symmetric(horizontal: 26), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26))),
          onPressed: _working || _open ? null : () => _decide(approve: true),
          child: Text(_working ? 'One moment…' : card.title == moneyIn ? 'Yes, it is in' : 'Approve'),
        ),
        TextButton(key: const Key('here-no'), onPressed: _working ? null : () => _decide(approve: false), child: Text(card.title == moneyIn ? 'Not yet' : widget.no, style: const TextStyle(color: OfficeColors.ink))),
        if (widget.sheet) TextButton(key: const Key('here-later'), onPressed: _working ? null : () => widget.onChoice?.call(ApprovalChoice.later), child: const Text('Decide later', style: TextStyle(color: OfficeColors.quiet))),
      ]),
      if (card.instead case final other? when PageScopeHost.of(context)?.house?.go != null)
        TextButton(key: const Key('here-instead'), style: TextButton.styleFrom(padding: EdgeInsets.zero), onPressed: _working || _open ? null : () => _instead(other.quote, other.words), child: Text(other.words)),
      Padding(padding: const EdgeInsets.only(top: 6), child: Text(_open ? 'Save or cancel your correction first.' : 'Nothing is recorded until you approve.', style: const TextStyle(fontSize: 12, color: OfficeColors.quiet))),
    ]);
    if (!widget.sheet) return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [what, buttons]);
    // while a decision is on its way the sheet stays: closing it then would lose what happened
    return PopScope(
      canPop: !_working,
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [Flexible(child: SingleChildScrollView(child: what)), buttons]),
    );
  }
}

/// Opens the card over whatever is on the screen and answers what was chosen. Closing it any other way leaves the action waiting.
Future<ApprovalChoice> showApproval(BuildContext context, Approvable approvable, HeldCard card, {required String no}) async {
  final chosen = await showModalBottomSheet<ApprovalChoice>(
    context: context,
    isScrollControlled: true,
    enableDrag: false,
    backgroundColor: OfficeColors.paper,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
    constraints: BoxConstraints(maxWidth: 560, maxHeight: MediaQuery.sizeOf(context).height * 0.88),
    builder: (sheet) => PageTag(
      kind: 'approval',
      label: card.title,
      quiet: true,
      child: SafeArea(
        child: Padding(
          // room for the keyboard while a line is being corrected
          padding: EdgeInsets.fromLTRB(24, 24, 24, 16 + MediaQuery.viewInsetsOf(sheet).bottom),
          child: ApprovalHere(approvable: approvable, card: card, no: no, sheet: true, onChoice: (c) => Navigator.of(sheet).pop(c)),
        ),
      ),
    ),
  );
  return chosen ?? ApprovalChoice.later;
}

/// What became of something sent from a form or a page.
class Sent {
  const Sent({this.problem, this.waiting = false, this.settled = false, this.approved = false, this.said, this.refused, this.documentId});

  /// The engine's reason (or ours) when it was not taken.
  final String? problem;

  /// Held, but not decided here: this person does not approve it, or its card could not be read.
  final bool waiting;

  /// Decided here, or left for later on purpose: the form is finished with.
  final bool settled;
  final bool approved;

  /// The one line to show, or null when the person chose to change it.
  final String? said;

  /// The engine's code for why it was not taken (for example not_permitted).
  final String? refused;

  /// The document the approval made.
  final int? documentId;
}

/// Sends a proposal and offers it for approval on the spot. With [keepsInput] the page still holds what was typed, so "no" is "Change it" and nothing is lost.
Future<Sent> sendAndDecide(BuildContext context, EngineApi api, String capability, Map<String, Object?> payload, String said, {bool keepsInput = false, String failed = 'That could not be sent. Try again.'}) async {
  int id;
  try {
    final r = await api.propose(capability, payload, said);
    final p = parseProposal(r.status, r.body);
    final actionId = p.actionId;
    if (!p.held || actionId == null) return Sent(problem: p.message ?? failed, said: p.message ?? failed, refused: p.error);
    id = actionId;
  } catch (e) {
    final words = noAnswerWords(e, other: failed);
    return Sent(problem: words, said: words);
  }
  if (!context.mounted) return const Sent(waiting: true, said: sentToWait);
  return decideHere(context, api, id, keepsInput: keepsInput);
}

/// Offers one waiting action for approval on the spot.
Future<Sent> decideHere(BuildContext context, EngineApi api, int id, {bool keepsInput = false}) async {
  final approvable = Approvable(api, id);
  final card = await approvable.card();
  if (card == null || !context.mounted) return const Sent(waiting: true, said: sentToWait);
  switch (await showApproval(context, approvable, card, no: keepsInput ? 'Change it' : 'Decline')) {
    case ApprovalChoice.approved:
      return Sent(settled: true, approved: true, said: 'Done: it is now recorded.', documentId: approvable.documentId);
    case ApprovalChoice.later:
      return const Sent(settled: true, said: keptForLater);
    case ApprovalChoice.notDone:
      return Sent(said: keepsInput ? null : 'Declined: nothing was recorded.');
  }
}

/// [sendAndDecide] for a form that closes once it is finished with: the outcome is said in passing and the person is back where they were.
Future<Sent> sendForm(BuildContext context, EngineApi api, String capability, Map<String, Object?> payload, String said) async {
  final messenger = ScaffoldMessenger.maybeOf(context);
  final sent = await sendAndDecide(context, api, capability, payload, said, keepsInput: true);
  if (sent.settled) messenger?.showSnackBar(SnackBar(content: Text(sent.said!)));
  return sent;
}
