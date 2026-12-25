// The assistant screen: a typed sentence goes to the engine's interpreter (EngineApi.interpret); the engine answers a read, HOLDS a write for a person (shown with Approve and Decline), or says it did not understand. The screen computes
// nothing: it formats what the engine returned (assistant_model.dart). It talks only to the EngineApi, so it runs on recorded answers in the demo and on the real client when one is connected (a separate step that needs Pierre's approval).
import 'package:flutter/material.dart';

import '../slice_model.dart' show randFromMinor;
import 'assistant_model.dart';
import 'engine_api.dart';
import 'held_context.dart';
import 'voice_recorder.dart';
import '../data/approvable.dart' show unsure;
import '../data/sent_once.dart';

class _Turn {
  String said;
  AssistantTurn? turn;
  HeldAction? held;
  Map<int, String> names = <int, String>{};
  Map<String, Object?>? draft;
  String? decision;
  bool decided = false;
  bool working = false;
  _Turn(this.said);
}

/// A picture the person chose to send (from the camera or the gallery). The panel does not know where it came from.
class EngineCaptureFile {
  final List<int> bytes;
  final String filename;
  final String contentType;
  const EngineCaptureFile({required this.bytes, this.filename = 'photo.jpg', this.contentType = 'image/jpeg'});
}

class AssistantPanel extends StatefulWidget {
  final EngineApi api;
  final String? footnote;

  /// How the person chooses a picture. When it is null (the recorded demo) there are no capture buttons.
  final Future<EngineCaptureFile?> Function()? pickPhoto;

  /// The microphone. When it is null there is no voice button.
  final VoiceRecorder? recorder;
  const AssistantPanel({super.key, required this.api, this.footnote, this.pickPhoto, this.recorder});

  @override
  State<AssistantPanel> createState() => _AssistantPanelState();
}

class _AssistantPanelState extends State<AssistantPanel> {
  final TextEditingController _controller = TextEditingController();
  final List<_Turn> _turns = <_Turn>[];
  bool _asking = false;
  bool _recording = false;
  int? _inboxParty; // the customer chosen for a voice note going to the inbox
  int? _inboxJob; // the job chosen for it, when the customer has one
  bool _toInbox = false; // the person chose "to the inbox" for the voice note being recorded

  /// Asks which customer a filed capture is about. Returns 0 for "none yet", a customer's id, or null when the person backed out. The choice is the person's: nothing is guessed from the file.
  Future<int?> _askCustomer() async {
    var customers = <PartyEntry>[];
    try {
      final r = await widget.api.parties(role: 'customer');
      customers = (parsePartyList(r.status, r.body) ?? <PartyEntry>[]).where((x) => x.isCustomer).toList();
    } catch (_) {
      customers = <PartyEntry>[];
    }
    if (!mounted) return null;
    return showDialog<int>(context: context, builder: (c) => SimpleDialog(title: const Text('Who is it about?'), children: [
      SimpleDialogOption(key: const Key('inbox-no-customer'), onPressed: () => Navigator.pop(c, 0), child: const Text('No customer yet')),
      for (final x in customers) SimpleDialogOption(key: Key('inbox-customer-${x.id}'), onPressed: () => Navigator.pop(c, x.id), child: Text(x.name)),
    ]));
  }

  /// Asks which of this customer's jobs a filed capture belongs to. Returns 0 for "no particular job", a job's id, or null when the person backed out. When the customer has no jobs there is nothing to ask and it is 0.
  Future<int?> _askJob(int partyId) async {
    var jobs = <JobEntry>[];
    try {
      final r = await widget.api.jobs();
      jobs = (parseJobList(r.status, r.body) ?? <JobEntry>[]).where((j) => j.partyId == partyId).toList();
    } catch (_) {
      jobs = <JobEntry>[];
    }
    if (jobs.isEmpty) return 0;
    if (!mounted) return null;
    return showDialog<int>(context: context, builder: (c) => SimpleDialog(title: const Text('Which job?'), children: [
      SimpleDialogOption(key: const Key('inbox-no-job'), onPressed: () => Navigator.pop(c, 0), child: const Text('No particular job')),
      for (final j in jobs) SimpleDialogOption(key: Key('inbox-job-${j.id}'), onPressed: () => Navigator.pop(c, j.id), child: Text(j.description)),
    ]));
  }

  /// First tap starts recording; the second stops and sends it to the engine, which hears it and answers as it would a typed sentence. Whatever was heard is shown back.
  Future<void> _toggleVoice({bool inbox = false}) async {
    final recorder = widget.recorder;
    if (recorder == null || _asking) return;
    if (!_recording) {
      int? chosen;
      int? chosenJob;
      if (inbox) {
        chosen = await _askCustomer();
        if (chosen == null || !mounted) return;
        if (chosen > 0) {
          final j = await _askJob(chosen);
          if (j == null || !mounted) return;
          chosenJob = j > 0 ? j : null;
        }
      }
      bool started;
      try {
        started = await recorder.start();
      } catch (_) {
        started = false;
      }
      if (!mounted) return;
      if (!started) {
        final denied = _Turn('Voice note');
        denied.turn = const AssistantTurn(kind: AssistantKind.refused, message: 'The microphone could not be used, so nothing was recorded.');
        setState(() => _turns.insert(0, denied));
        return;
      }
      setState(() {
        _recording = true;
        _toInbox = inbox;
        _inboxParty = chosen != null && chosen > 0 ? chosen : null;
        _inboxJob = chosenJob;
      });
      return;
    }
    setState(() {
      _recording = false;
      _asking = true;
    });
    VoiceNote? note;
    try {
      note = await recorder.stop();
    } catch (_) {
      note = null;
    }
    if (!mounted) return;
    final t = _Turn('Voice note');
    if (note == null || note.bytes.isEmpty) {
      t.turn = const AssistantTurn(kind: AssistantKind.refused, message: 'There was no sound, so nothing was recorded.');
      setState(() {
        _turns.insert(0, t);
        _asking = false;
      });
      return;
    }
    setState(() => _turns.insert(0, t));
    AssistantTurn turn;
    try {
      final response = await widget.api.captureAudio(note.bytes, idempotencyKey: 'voice-${DateTime.now().microsecondsSinceEpoch}', intent: _toInbox ? 'inbox' : null, partyId: _toInbox ? _inboxParty : null, jobId: _toInbox ? _inboxJob : null, filename: note.filename, contentType: note.contentType);
      turn = parseInterpret(response.status, response.body);
      final body = response.body;
      final heard = body is Map ? body['transcript'] : null;
      if (heard is String && heard.trim().isNotEmpty) t.said = 'Voice note: “${heard.trim()}”';
    } catch (_) {
      turn = const AssistantTurn.unusable();
    }
    HeldAction? held;
    var names = <int, String>{};
    Map<String, Object?>? draft;
    if (turn.kind == AssistantKind.held && turn.actionId != null) {
      try {
        final response = await widget.api.pending();
        held = parseHeld(response.status, response.body, turn.actionId!);
        if (held != null) {
          final context = await loadHeldContext(widget.api, held);
          names = context.names;
          draft = context.draft;
        }
      } catch (_) {
        held = null;
      }
    }
    if (!mounted) return;
    setState(() {
      t.turn = turn;
      t.held = held;
      t.names = names;
      t.draft = draft;
      _asking = false;
    });
  }

  Future<void> _ask() async {
    final text = _controller.text.trim();
    if (text.isEmpty || _asking) return;
    _controller.clear();
    final t = _Turn(text);
    setState(() {
      _turns.insert(0, t);
      _asking = true;
    });
    AssistantTurn turn;
    try {
      final response = await widget.api.interpret(text);
      turn = parseInterpret(response.status, response.body);
    } catch (_) {
      turn = const AssistantTurn.unusable();
    }
    HeldAction? held;
    var names = <int, String>{};
    Map<String, Object?>? draft;
    if (turn.kind == AssistantKind.held && turn.actionId != null) {
      try {
        final response = await widget.api.pending();
        held = parseHeld(response.status, response.body, turn.actionId!);
        if (held != null) {
          final context = await loadHeldContext(widget.api, held);
          names = context.names;
          draft = context.draft;
        }
      } catch (_) {
        held = null;
      }
    }
    if (!mounted) return;
    setState(() {
      t.turn = turn;
      t.held = held;
      t.names = names;
      t.draft = draft;
      _asking = false;
    });
  }

  /// Sends a picture the person chose. [intent] is what the PERSON says it is (null: only keep it); the picture never decides that.
  Future<void> _capture(String said, String? intent) async {
    final pick = widget.pickPhoto;
    if (pick == null || _asking) return;
    int? party;
    int? job;
    if (intent == 'inbox') {
      final chosen = await _askCustomer();
      if (chosen == null || !mounted) return;
      party = chosen > 0 ? chosen : null;
      if (party != null) {
        final j = await _askJob(party);
        if (j == null || !mounted) return;
        job = j > 0 ? j : null;
      }
    }
    final file = await pick();
    if (file == null || !mounted) return;
    final t = _Turn(said);
    setState(() {
      _turns.insert(0, t);
      _asking = true;
    });
    AssistantTurn turn;
    try {
      final response = await widget.api.captureImage(file.bytes, kind: 'photo', idempotencyKey: 'photo-${DateTime.now().microsecondsSinceEpoch}', intent: intent, partyId: party, jobId: job, filename: file.filename, contentType: file.contentType);
      turn = parseInterpret(response.status, response.body);
    } catch (_) {
      turn = const AssistantTurn.unusable();
    }
    HeldAction? held;
    var names = <int, String>{};
    Map<String, Object?>? draft;
    if (turn.kind == AssistantKind.held && turn.actionId != null) {
      try {
        final response = await widget.api.pending();
        held = parseHeld(response.status, response.body, turn.actionId!);
        if (held != null) {
          final context = await loadHeldContext(widget.api, held);
          names = context.names;
          draft = context.draft;
        }
      } catch (_) {
        held = null;
      }
    }
    if (!mounted) return;
    setState(() {
      t.turn = turn;
      t.held = held;
      t.names = names;
      t.draft = draft;
      _asking = false;
    });
  }

  Future<void> _decide(_Turn t, {required bool confirm}) async {
    final held = t.held;
    if (held == null || t.decided || t.working) return;
    setState(() => t.working = true);
    AssistantOutcome outcome;
    try {
      final response = confirm ? await widget.api.confirm(held.id) : await widget.api.reject(held.id);
      outcome = parseDecision(response.status, response.body, confirmed: confirm);
    } catch (e) {
      outcome = AssistantOutcome(ok: false, message: noAnswerWords(e, other: unsure));
    }
    if (!mounted) return;
    setState(() {
      t.working = false;
      t.decided = outcome.ok;
      t.decision = outcome.message;
    });
  }

  Widget _card(_Turn t) {
    final turn = t.turn;
    if (turn == null) return const Padding(padding: EdgeInsets.all(12), child: Text('Reading that…', style: TextStyle(color: Color(0xFF8A8A90))));
    switch (turn.kind) {
      case AssistantKind.parties:
      case AssistantKind.ambiguous:
        if (turn.parties.isEmpty) return const Padding(padding: EdgeInsets.all(12), child: Text('There is nobody by that name.'));
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (turn.kind == AssistantKind.ambiguous) const Padding(padding: EdgeInsets.fromLTRB(12, 12, 12, 0), child: Text('More than one matches. Which one do you mean?')),
          for (final p in turn.parties) ListTile(key: Key('party-${p.id}'), dense: true, title: Text(p.name), subtitle: Text(p.roles)),
        ]);
      case AssistantKind.vat:
        final v = turn.vat!;
        Widget row(String label, int minor) => Padding(padding: const EdgeInsets.symmetric(vertical: 2), child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text(label), Text(randFromMinor(minor))]));
        return Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('VAT ${v.from} to ${v.to}${v.locked ? ' (locked)' : ''}', style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          row('Standard-rated supplies, with VAT (field 1)', v.field1Minor),
          row('Output tax (field 4)', v.field4Minor),
          row('Input tax', v.inputTaxMinor),
          row('Net VAT', v.netVatMinor),
          if (v.incompleteDocuments > 0) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${v.incompleteDocuments} document(s) still lack tax particulars.', style: const TextStyle(color: Color(0xFFC9A227)))),
          for (final n in v.notes) Padding(padding: const EdgeInsets.only(top: 4), child: Text(n, style: const TextStyle(fontSize: 12, color: Color(0xFF8A8A90)))),
        ]));
      case AssistantKind.expenses:
        if (turn.expenses.isEmpty) return const Padding(padding: EdgeInsets.all(12), child: Text('No expenses match.'));
        return Column(children: [
          for (final e in turn.expenses) ListTile(key: Key('expense-${e.id}'), dense: true, title: Text('${e.supplier} · ${e.category.replaceAll('_', ' ')}'), subtitle: Text('${e.incurredOn} · input tax ${e.claimable ? 'claimable' : 'not claimable'}'), trailing: Text(randFromMinor(e.grossMinor))),
        ]);
      case AssistantKind.held:
        final held = t.held;
        return Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(held == null ? 'Waiting for your approval' : heldHeading(held), style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          const Text('Nothing is recorded until you approve it.', style: TextStyle(fontSize: 12, color: Color(0xFF8A8A90))),
          if (held != null) for (final l in heldLines(held, names: t.names, draft: t.draft)) Padding(padding: const EdgeInsets.symmetric(vertical: 2), child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text(l.label), Flexible(child: Text(l.value, textAlign: TextAlign.right))])),
          if (t.decision != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(t.decision!, key: const Key('decision-line'))),
          if (held != null && !t.decided) Padding(padding: const EdgeInsets.only(top: 8), child: Row(children: [
            FilledButton(key: Key('approve-${held.id}'), onPressed: t.working ? null : () => _decide(t, confirm: true), child: const Text('Approve')),
            const SizedBox(width: 8),
            OutlinedButton(key: Key('decline-${held.id}'), onPressed: t.working ? null : () => _decide(t, confirm: false), child: const Text('Decline')),
          ])),
        ]));
      case AssistantKind.notUnderstood:
        return const Padding(padding: EdgeInsets.all(12), child: Text('I did not understand that as something I can do, so nothing was done.'));
      case AssistantKind.refused:
        return Padding(padding: const EdgeInsets.all(12), child: Text(turn.message ?? 'That was not possible.'));
      case AssistantKind.captured:
        return Padding(padding: const EdgeInsets.all(12), child: Text(turn.message ?? 'Saved. Nothing was done with it.', key: const Key('captured-line')));
      case AssistantKind.explained:
        return Padding(padding: const EdgeInsets.all(12), child: Text(turn.told ?? '', key: const Key('told-line')));
      case AssistantKind.unusable:
        return const Padding(padding: EdgeInsets.all(12), child: Text('The Office did not answer that clearly.'));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      Padding(padding: const EdgeInsets.fromLTRB(12, 12, 12, 4), child: Row(children: [
        Expanded(child: TextField(key: const Key('assistant-field'), controller: _controller, textInputAction: TextInputAction.send, onSubmitted: (_) => _ask(), decoration: const InputDecoration(hintText: 'e.g. “What is my VAT this month?”', border: OutlineInputBorder()))),
        const SizedBox(width: 8),
        IconButton(key: const Key('assistant-send'), onPressed: _asking ? null : _ask, icon: const Icon(Icons.send)),
      ])),
      if (widget.recorder != null) Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Wrap(spacing: 8, children: [FilledButton.icon(key: const Key('capture-voice'), onPressed: _asking ? null : _toggleVoice, icon: Icon(_recording ? Icons.stop : Icons.mic), label: Text(_recording ? (_toInbox ? 'Stop and file in inbox' : 'Stop and send') : 'Record a voice note')), if (!_recording) OutlinedButton(key: const Key('capture-voice-inbox'), onPressed: _asking ? null : () => _toggleVoice(inbox: true), child: const Text('Voice note to inbox'))])),
      if (widget.pickPhoto != null) Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Wrap(spacing: 8, children: [
        OutlinedButton(key: const Key('capture-photo'), onPressed: _asking ? null : () => _capture('Photo kept', null), child: const Text('Keep a photo')),
        OutlinedButton(key: const Key('capture-inbox-photo'), onPressed: _asking ? null : () => _capture('Photo for the inbox', 'inbox'), child: const Text('File a photo in the inbox')),
        OutlinedButton(key: const Key('capture-receipt'), onPressed: _asking ? null : () => _capture('Receipt photo', 'expense'), child: const Text('Record a receipt')),
        OutlinedButton(key: const Key('capture-bill'), onPressed: _asking ? null : () => _capture('Supplier bill photo', 'supplier_bill'), child: const Text('Record a bill')),
      ])),
      if (widget.footnote != null) Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Align(alignment: Alignment.centerLeft, child: Text(widget.footnote!, style: const TextStyle(fontSize: 11, color: Color(0xFF8A8A90))))),
      Expanded(child: ListView(padding: const EdgeInsets.all(12), children: [
        for (final t in _turns) Card(key: ValueKey<_Turn>(t), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.fromLTRB(12, 10, 12, 0), child: Text(t.said, style: const TextStyle(color: Color(0xFF8A8A90), fontSize: 12))),
          if (t.turn?.told != null && t.turn!.kind != AssistantKind.explained) Padding(padding: const EdgeInsets.fromLTRB(12, 8, 12, 0), child: Text(t.turn!.told!, key: const Key('told-line'))),
          _card(t),
        ])),
      ])),
    ]);
  }
}
