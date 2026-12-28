// The bank accounts customers pay into, and which papers show each (docs/decisions/paying.md). Kept with the business's stationery: GET /engine/brand, changed by an approved business.brand.set.
class PayAccount {
  const PayAccount({required this.bank, required this.holder, required this.number, this.branch = '', this.type = '', this.quote = false, this.deposit = true, this.last = true});
  final String bank, holder, number, branch, type;

  /// Shown on quotes, on deposit invoices, on final and other invoices.
  final bool quote, deposit, last;

  String get _plain => number.replaceAll(RegExp('[^0-9A-Za-z]'), '');
  String get ending => _plain.length > 4 ? _plain.substring(_plain.length - 4) : _plain;
  bool sameAs(PayAccount o) => _plain.toLowerCase() == o._plain.toLowerCase();

  PayAccount on({bool? quote, bool? deposit, bool? last}) => PayAccount(bank: bank, holder: holder, number: number, branch: branch, type: type, quote: quote ?? this.quote, deposit: deposit ?? this.deposit, last: last ?? this.last);
  Map<String, Object?> toJson() => <String, Object?>{'bank': bank, 'holder': holder, 'number': number, if (branch.isNotEmpty) 'branch': branch, if (type.isNotEmpty) 'type': type, 'quote': quote, 'deposit': deposit, 'final': last};
}

/// What is kept now; null when it could not be read. [words] is the one text box from before, still printed while there are no accounts.
({List<PayAccount> accounts, String words})? parsePayAccounts(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null, b = r is Map ? r['brand'] : null;
  if (b is! Map) return null;
  String text(Object? v) => v is String ? v : '';
  final list = b['bankAccounts'];
  return (
    accounts: <PayAccount>[
      if (list is List)
        for (final a in list)
          if (a is Map) PayAccount(bank: text(a['bank']), holder: text(a['holder']), number: text(a['number']), branch: text(a['branch']), type: text(a['type']), quote: a['quote'] == true, deposit: a['deposit'] == true, last: a['final'] == true),
    ],
    words: text(b['bankDetails']),
  );
}

/// What a customer would trip over with these switches, in one sentence each.
List<String> payTrouble(List<PayAccount> all) {
  if (all.isEmpty) return const <String>[];
  final q = all.where((a) => a.quote).toList(), d = all.where((a) => a.deposit).toList(), f = all.where((a) => a.last).toList();
  bool strange(List<PayAccount> now, List<PayAccount> before) => before.isNotEmpty && now.any((a) => !before.contains(a));
  return <String>[
    if (d.isEmpty) 'A deposit invoice will not say where to pay.',
    if (f.isEmpty) 'A final invoice will not say where to pay.',
    if (strange(d, q)) 'A deposit invoice shows an account that the quote does not. The customer may think it is fraud.',
    if (strange(f, d.isEmpty ? q : d)) 'A final invoice shows an account that the ${d.isEmpty ? 'quote' : 'deposit invoice'} does not. The customer may think it is fraud.',
  ];
}
