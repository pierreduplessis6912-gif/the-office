// Draws the answers behind open questions (docs/decisions/orb-ask.md): what was spent and where, a customer's statement, what sold and what it earned, the story with somebody, what a search found, what one customer owes, and which of several people was
// meant. Pinned by app/test/story_answers_test.dart. Every figure is the engine's; a line that has a page of its own can be opened.
import '../core/orb_answer.dart';
import '../slice_model.dart' show randFromMinor;

typedef _M = Map<String, Object?>;
_M? _map(Object? v) => v is Map ? v.cast<String, Object?>() : null;
List<_M> _list(Object? v) => v is List ? <_M>[for (final x in v) if (x is Map) x.cast<String, Object?>()] : const <_M>[];
String _s(Object? v) => v is String ? v : '';
String _r(Object? minor) => minor is int ? randFromMinor(minor) : '';
({String kind, int id})? _ref(Object? v) {
  final m = _map(v);
  return m != null && m['kind'] is String && m['id'] is int ? (kind: m['kind'] as String, id: m['id'] as int) : null;
}

String _words(Object? key) {
  final k = _s(key).replaceAll('_', ' ');
  return k.isEmpty ? '' : '${k[0].toUpperCase()}${k.substring(1)}';
}

List<String> _notes(_M r) => <String>[for (final n in r['notes'] is List ? r['notes'] as List : const <Object?>[]) if (n is String) n];

/// The answer for one read, or null when this file does not draw it.
OrbAnswer? parseStory(Object? capability, _M r) => switch (capability) {
      'reports.spend' => _spend(r),
      'party.statement' => _statement(r),
      'payment.reminder' => _reminder(r),
      'page.open' => _open(r),
      'reports.product_sales' => _sales(r),
      'party.story' => _story(r),
      'records.find' => _found(r),
      'receivables.query' => _owes(r),
      _ => null,
    };

/// Several people fit the name that was said: the engine gives them all and never picks.
OrbAnswer? parseWhich(Object? capability, _M r) {
  final people = _list(r['parties']);
  if (capability == 'parties.find' || people.length < 2) return null;
  return OrbAnswer('Which one?', <AnswerView>[AnswerView('Several fit that name', '${people.length} people', <AnswerRow>[for (final p in people) AnswerRow(_s(p['name']), '', open: _ref(p['ref']))])], const <String>['Which one do you mean?'], words: 'Which one do you mean?');
}

/// The same with what was asked for kept beside it: the answer finishes that (worker/src/engine/which-one.ts).
OrbAnswer? parseAsked(_M body, _M? r) {
  final which = _map(body['which']), told = _s(_map(body['told'])?['text']);
  if (which == null || r == null) return null;
  final among = _list(r['parties']).isNotEmpty ? _list(r['parties']) : _list(r['items']);
  final options = <({int id, String name, String hint})>[for (final p in among) if (p['id'] is int && _s(p['name']).isNotEmpty) (id: p['id'] as int, name: _s(p['name']), hint: _s(_map(p['contact'])?['phone']).isNotEmpty ? _s(_map(p['contact'])?['phone']) : _s(p['sku']))];
  if (options.isEmpty) return null;
  final words = told.isEmpty ? 'Which one do you mean?' : told;
  return OrbAnswer('Which one?', const <AnswerView>[], <String>[words], words: words, which: OrbWhich(name: _s(which['name']), options: options, canBeNew: which['canBeNew'] == true, token: which), footer: 'Nothing was recorded yet.');
}

AnswerRow _record(_M x) => AnswerRow('${_words(x['what'] ?? x['kind'])}${x['number'] is int ? ' #${x['number']}' : ''} · ${_s(x['on'])}', _r(x['totalMinor']), open: _ref(x['ref']));

OrbAnswer _spend(_M r) {
  final rows = _list(r['rows']), one = r['supplier'] is String;
  return OrbAnswer(one ? 'Spent at ${r['supplier']}' : 'What was spent', <AnswerView>[
    AnswerView('${_s(r['from'])} to ${_s(r['to'])}', _r(r['totalMinor']), <AnswerRow>[
      if (one) ...[for (final x in rows) for (final d in _list(x['records'])) _record(d)]
      else for (final x in rows) AnswerRow(_s(x['supplierName']), _r(x['totalMinor']), sources: <AnswerRow>[for (final d in _list(x['records'])) _record(d)]),
    ]),
  ], _notes(r));
}

/// A page to open; the words are only for a place that cannot open it.
OrbAnswer? _open(_M r) {
  final title = _s(r['title']), room = _s(r['room']), ref = _ref(r['ref']);
  final go = ref != null ? OrbGo.record(ref, title) : (room.isEmpty ? null : OrbGo.room(room, title));
  return go == null ? null : OrbAnswer(title, const <AnswerView>[], <String>['Opening $title.'], go: go, footer: 'Nothing was recorded.');
}

/// A message asking a customer to pay, ready to check and send.
OrbAnswer? _reminder(_M r) {
  final to = _s(r['name']), message = _s(r['message']), phone = _s(r['phone']), email = _s(r['email']), subject = _s(r['subject']), record = _s(r['record']);
  if (to.isEmpty || message.isEmpty) return null;
  return OrbAnswer('A reminder to $to', <AnswerView>[
    AnswerView('Unpaid', _r(r['totalMinor']), <AnswerRow>[for (final d in _list(r['invoices'])) AnswerRow('Invoice${d['number'] is int ? ' #${d['number']}' : ''} · ${_s(d['issuedOn'])}', _r(d['outstandingMinor']), open: _ref(d['ref']))]),
  ], const <String>[], letter: OrbLetter(to: to, message: message, phone: phone.isEmpty ? null : phone, email: email.isEmpty ? null : email, subject: subject.isEmpty ? null : subject, record: record.isEmpty ? null : record), footer: 'Nothing is sent until you send it.');
}

OrbAnswer _statement(_M r) {
  final id = _ref(r['ref'])?.id, closing = r['closingMinor'], who = _s(r['customer']), phone = _s(r['phone']), email = _s(r['email']), print = id == null ? null : 'report=statement&partyId=$id&from=${_s(r['from'])}&to=${_s(r['to'])}';
  final owes = closing is int && closing > 0 ? ' ${_r(closing)} is outstanding.' : '';
  return OrbAnswer('Statement for ${_s(r['customer'])}', <AnswerView>[
    AnswerView('${_s(r['from'])} to ${_s(r['to'])}', closing is int && closing < 0 ? '${_r(-closing)} in their favour' : '${_r(closing)} due', <AnswerRow>[
      AnswerRow('Brought forward', _r(r['openingMinor'])),
      for (final l in _list(r['lines'])) AnswerRow('${_words(l['what'])}${l['what'] == 'invoice' && l['number'] is int ? ' #${l['number']}' : ''} · ${_s(l['on'])}', l['paidMinor'] is int && (l['paidMinor'] as int) > 0 ? '-${_r(l['paidMinor'])}' : _r(l['chargeMinor']), open: _ref(l['ref'])),
    ]),
  ], const <String>[], print: print, paper: print == null || who.isEmpty ? null : OrbLetter(to: who, message: 'Hi $who\n\nHere is your statement from ${_s(r['from'])} to ${_s(r['to'])}.$owes', phone: phone.isEmpty ? null : phone, email: email.isEmpty ? null : email, subject: 'Statement for $who', print: print), printWords: 'Open the statement as a PDF');
}

OrbAnswer _sales(_M r) {
  final before = _map(r['compared']), total = _map(r['total']) ?? const <String, Object?>{}, was = _map(r['totalBefore']), change = r['salesChangePercent'];
  String line(_M x) => '${_r(x['netMinor'])}${x['marginPercent'] is num ? ' · ${x['marginPercent']}% margin' : ''}';
  return OrbAnswer(_s(r['words']).isEmpty ? 'What sold' : 'Sales of ${_s(r['words'])}', <AnswerView>[
    AnswerView('${_s(r['from'])} to ${_s(r['to'])}, before VAT', _r(total['netMinor']), <AnswerRow>[
      if (was != null) AnswerRow('Same days a year before', '${_r(was['netMinor'])}${change is num ? ' (${change > 0 ? '+' : ''}$change%)' : ''}'),
      for (final x in _list(r['rows']))
        AnswerRow(_s(x['name']), line(x), open: _ref(x['ref']), sources: <AnswerRow>[
          if (_map(x['before']) != null) ...[AnswerRow('This period', line(x)), AnswerRow('A year before', line(_map(x['before'])!)), if (x['marginMinor'] is int) AnswerRow('Earned on it', _r(x['marginMinor'])), if (_map(x['before'])!['marginMinor'] is int) AnswerRow('Earned a year before', _r(_map(x['before'])!['marginMinor']))],
        ]),
    ]),
  ], <String>[..._notes(r), if (before != null) 'Held against ${_s(before['from'])} to ${_s(before['to'])}, the same days a year before.']);
}

OrbAnswer _story(_M r) {
  final written = _map(r['writtenDown']) ?? const <String, Object?>{}, rows = <AnswerRow>[];
  void dealings(String title, _M? d) {
    if (d == null) return;
    rows.add(AnswerRow(title, _s(d['lastOn']), sources: <AnswerRow>[AnswerRow('First', _s(d['firstOn'])), AnswerRow('Times', '${d['count']}'), for (final y in _list(d['byYear'])) AnswerRow(_s(y['year']), _r(y['totalMinor'])), for (final x in _list(d['latest'])) _record(x)]));
  }
  dealings('Last bought from them', _map(r['boughtFromThem']));
  dealings('Last sold to them', _map(r['soldToThem']));
  for (final n in _list(written['notes'])) {
    rows.add(AnswerRow('Note, ${_s(n['on'])}: ${_s(n['text'])}', ''));
  }
  for (final m in _list(written['messages'])) {
    rows.add(AnswerRow('Message, ${_s(m['on'])}: ${_s(m['text'])}', '', open: _ref(m['ref'])));
  }
  for (final p in _list(r['priceMoves'])) {
    rows.add(AnswerRow('${_s(p['item'])} went ${_s(p['direction'])}', '${p['percent'] ?? ''}%'));
  }
  for (final p in _list(r['suppliedSince'])) {
    rows.add(AnswerRow('${_s(p['item'])} now from', _s(p['now'])));
  }
  for (final p in _list(r['problemsWithDeliveries'])) {
    rows.add(AnswerRow('Bad delivery: ${_s(p['what'])}', _s(p['on']), open: _ref(p['ref'])));
  }
  rows.add(AnswerRow('Open ${_s(r['name'])}', '', open: _ref(r['ref'])));
  final says = r['says'];
  return OrbAnswer(_s(r['name']), <AnswerView>[AnswerView('What is on record', _s(r['name']), rows)], <String>[for (final x in says is List ? says : const <Object?>[]) if (x is String) x]);
}

OrbAnswer _found(_M r) {
  final found = _list(r['records']);
  return OrbAnswer(found.isEmpty ? 'Nothing found' : 'What I found', <AnswerView>[
    if (found.isNotEmpty)
      AnswerView('On record', found.length == 1 ? _s(found.first['title']) : '${found.length} records', <AnswerRow>[
        for (final x in found) AnswerRow(<String>[_s(x['title']), _s(x['who']), _s(x['where'])].where((p) => p.isNotEmpty).join(' · '), x['amountMinor'] is int ? _r(x['amountMinor']) : _s(x['status']), open: _ref(x['ref'])),
      ]),
  ], <String>[if (r['onlySomeWords'] == true) 'Nothing has all of those words. These have some of them.', if (found.isEmpty) 'Nothing on record has those words. Try another word for it.']);
}

OrbAnswer? _owes(_M r) {
  final who = _map(r['party']);
  if (who == null || r['totalMinor'] is! int) return null;
  final credit = r['unappliedCreditMinor'];
  return OrbAnswer(_s(who['name']), <AnswerView>[
    AnswerView('Owed to you', _r(r['totalMinor']), <AnswerRow>[
      for (final d in _list(r['documents'])) if (d['outstandingMinor'] is int && (d['outstandingMinor'] as int) > 0) AnswerRow('${_words(d['kind'])}${d['number'] is int ? ' #${d['number']}' : ''} · ${_s(d['issuedOn'])}', _r(d['outstandingMinor']), open: _ref(d['ref'])),
      if (credit is int && credit > 0) AnswerRow('Credit they hold', _r(credit)),
      if (who['id'] is int) AnswerRow('Open ${_s(who['name'])}', '', open: (kind: 'party', id: who['id'] as int)),
    ]),
  ], const <String>[]);
}
