// What comes after a customer's yes (docs/decisions/after-the-yes.md), as the engine works it out: what a deposit would come to, the invoices made from the quote, what is still to be invoiced, and the job. Every figure is the engine's.
import '../engine/engine_api.dart';

abstract class AfterYesApi {
  /// POST /engine/quotes/next, with the deposit as a percentage or as an amount; neither: what the business asked for last.
  Future<EngineResponse> quoteNext(int quotationId, {int? percent, int? amountMinor});
}

class YesInvoice {
  const YesInvoice({required this.id, required this.number, required this.part, required this.grossMinor, required this.outstandingMinor, required this.sent, required this.opened, this.said});

  /// They say it is paid: the payment that waits for a look in the bank, and whether they sent a proof.
  final ({int actionId, bool proof})? said;
  final int id, grossMinor, outstandingMinor;
  final int? number;

  /// deposit, balance or full.
  final String part;
  final bool sent, opened;
}

class YesJob {
  const YesJob({required this.id, required this.description, required this.on, required this.who, required this.done, this.to, this.weekends = false});
  final int id;
  final String description;

  /// Its first day; [to] is its last one when it takes more than a day.
  final String? on, who, to;
  final bool weekends;
  final bool done;
}

class AfterYes {
  const AfterYes({
    required this.id,
    required this.number,
    required this.customerId,
    required this.customer,
    required this.what,
    required this.grossMinor,
    required this.accepted,
    required this.percent,
    this.noDeposit = false,
    required this.depositMinor,
    required this.restMinor,
    required this.depositNot,
    required this.leftMinor,
    required this.started,
    required this.invoices,
    required this.job,
    required this.jobWords,
    required this.site,
    this.pin,
    required this.people,
    required this.mayInvoice,
    required this.mayJob,
    this.mayPay = false,
    this.currency = 'ZAR',
    this.asked,
    this.marketing,
    this.saidYesOn,
  });

  /// The day they said yes.
  final String? saidYesOn;

  /// What was shown of the finished work, in a few words, and whether anything was; null while the work is not done.
  final ({String says, bool shown, bool ready})? marketing;
  final int id, number, customerId, grossMinor, leftMinor;
  final String customer, what, jobWords, site, currency;

  /// The customer's exact spot, when it is set.
  final String? pin;
  final bool accepted, started, mayInvoice, mayJob, mayPay;

  /// The quote said that no deposit is asked for.
  final bool noDeposit;

  /// The deposit asked about: its percentage (null for an amount), what it comes to, what is left after it, and why it cannot be when it cannot.
  final int? percent, depositMinor, restMinor;
  final String? depositNot;
  final List<YesInvoice> invoices;
  final YesJob? job;
  final List<({int id, String name})> people;

  /// Before the yes: how the quote stands with the customer. Null once it is accepted.
  final QuoteAsked? asked;
}

class QuoteAsked {
  const QuoteAsked({required this.on, required this.sent, required this.opened, required this.saidYes, required this.options, required this.over, required this.mayAccept});
  final String on;

  /// They chose it on their page, and somebody here still has to approve that.
  final bool sent, opened, saidYes, over, mayAccept;
  final int options;
}

AfterYes? parseAfterYes(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null, q = r is Map ? r['quotation'] : null;
  if (r is! Map || q is! Map) return null;
  int? whole(Object? v) => v is int ? v : null;
  String text(Object? v) => v is String ? v : '';
  final id = whole(q['id']), who = whole(q['customerId']), gross = whole(q['grossMinor']), left = whole(r['leftMinor']);
  if (id == null || who == null || gross == null || left == null) return null;
  final d = r['deposit'], j = r['job'], may = r['may'], s = r['suggested'], list = r['invoices'], people = r['people'], a = r['asked'];
  return AfterYes(
    id: id,
    number: whole(q['number']) ?? id,
    customerId: who,
    customer: text(q['customer']),
    what: text(q['what']),
    grossMinor: gross,
    accepted: q['status'] == 'accepted',
    percent: whole(r['percent']),
    noDeposit: r['noDeposit'] == true,
    depositMinor: d is Map ? whole(d['grossMinor']) : null,
    restMinor: d is Map ? whole(d['restMinor']) : null,
    depositNot: r['depositNot'] is String ? r['depositNot'] as String : null,
    leftMinor: left,
    started: r['started'] == true,
    invoices: <YesInvoice>[
      if (list is List)
        for (final i in list)
          if (i is Map && i['id'] is int && i['credited'] != true)
            YesInvoice(id: i['id'] as int, number: whole(i['number']), part: text(i['part']), grossMinor: whole(i['grossMinor']) ?? 0, outstandingMinor: whole(i['outstandingMinor']) ?? 0, sent: i['sent'] == true, opened: i['opened'] == true, said: i['said'] is Map && (i['said'] as Map)['actionId'] is int ? (actionId: (i['said'] as Map)['actionId'] as int, proof: (i['said'] as Map)['proof'] == true) : null),
    ],
    job: j is Map && j['id'] is int ? YesJob(id: j['id'] as int, description: text(j['description']), on: j['scheduledOn'] is String ? j['scheduledOn'] as String : null, who: j['who'] is String ? j['who'] as String : null, done: j['done'] == true, to: j['endsOn'] is String ? j['endsOn'] as String : null, weekends: j['weekends'] == true) : null,
    jobWords: s is Map ? text(s['description']) : '',
    site: s is Map ? text(s['siteAddress']) : '',
    pin: s is Map && s['mapPin'] is String ? s['mapPin'] as String : null,
    people: <({int id, String name})>[if (people is List) for (final p in people) if (p is Map && p['id'] is int) (id: p['id'] as int, name: text(p['name']))],
    mayInvoice: may is Map && may['invoice'] == true,
    mayJob: may is Map && may['job'] == true,
    mayPay: may is Map && may['pay'] == true,
    saidYesOn: q['acceptedOn'] is String ? q['acceptedOn'] as String : null,
    currency: text(q['currency']).isEmpty ? 'ZAR' : text(q['currency']),
    marketing: r['marketing'] is Map ? (says: text((r['marketing'] as Map)['badge']), shown: (r['marketing'] as Map)['state'] == 'shown', ready: (r['marketing'] as Map)['state'] == 'ready') : null,
    asked: a is Map ? QuoteAsked(on: text(a['on']), sent: a['sent'] == true, opened: a['opened'] == true, saidYes: a['saidYes'] == true, options: whole(a['options']) ?? 1, over: a['over'] == true, mayAccept: a['mayAccept'] == true) : null,
  );
}
