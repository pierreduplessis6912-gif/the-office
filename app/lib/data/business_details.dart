// The business's own details as the engine keeps them (GET /engine/business), and what a person changed. Pure: no widgets, no network.
class BusinessDetails {
  const BusinessDetails({this.name = '', this.trading = '', this.address = '', this.registration = '', this.vat = '', this.vatRegistered = false, this.pin, this.review = '', this.care = '', this.warranty = ''});
  final String name, trading, address, registration, vat;

  /// Where customers rate the business on Google.
  final String review;

  /// Their own words for the customer on the page of finished work: how to look after it, and the warranty.
  final String care, warranty;
  final bool vatRegistered;

  /// The exact spot on the map, "latitude,longitude"; null when it is not set.
  final String? pin;

  static String _tidy(String s) => s.trim().replaceAll(RegExp(r'\s+'), ' ');

  /// Only what differs from what is on file; an emptied line is taken off. A spot that stays is said again beside a new address: the person saw both.
  Map<String, Object?> changesFrom(BusinessDetails saved) {
    final out = <String, Object?>{};
    void line(String key, String now, String was) {
      if (_tidy(now) != _tidy(was)) out[key] = _tidy(now).isEmpty ? null : _tidy(now);
    }

    line('legalName', name, saved.name);
    line('tradingName', trading, saved.trading);
    line('address', address, saved.address);
    line('companyRegistrationNumber', registration, saved.registration);
    line('reviewLink', review, saved.review);
    for (final (key, now, was) in <(String, String, String)>[('careText', care, saved.care), ('warrantyText', warranty, saved.warranty)]) {
      if (now.trim() != was.trim()) out[key] = now.trim().isEmpty ? null : now.trim();   // its lines stay lines
    }
    if (vatRegistered != saved.vatRegistered) out['vatRegistered'] = vatRegistered;
    line('vatNumber', vatRegistered ? vat.replaceAll(' ', '') : '', saved.vat);
    if (pin != saved.pin || (pin != null && out['address'] is String)) out['mapPin'] = pin;
    return out;
  }
}

({BusinessDetails? details, String? message}) parseDetails(int status, Object? body) {
  final r = body is Map ? body['result'] : null, p = r is Map ? r['profile'] : null;
  if (status != 200 || p is! Map) return (details: null, message: body is Map && body['message'] is String ? body['message'] as String : null);
  String t(String k) => p[k] is String ? p[k] as String : '';
  return (
    details: BusinessDetails(name: t('legalName'), trading: t('tradingName'), address: t('address'), registration: t('companyRegistrationNumber'), review: t('reviewLink'), care: t('careText'), warranty: t('warrantyText'), vat: t('vatNumber'), vatRegistered: p['vatRegistered'] == true, pin: t('mapPin').isEmpty ? null : t('mapPin')),
    message: null,
  );
}
