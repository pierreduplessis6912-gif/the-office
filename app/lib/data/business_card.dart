// The business card as the engine gives it (GET /engine/card, worker/src/engine/card.ts), and what a person changed on the screen. Pure: no widgets, no network.

/// The photo of a printed card, as the engine keeps it.
class CardPhoto {
  const CardPhoto(this.key, this.width, this.height);
  final String key;
  final int width, height;
  static CardPhoto? from(Object? v) => v is Map && v['key'] is String && v['width'] is int && v['height'] is int ? CardPhoto(v['key'] as String, v['width'] as int, v['height'] as int) : null;
  Map<String, Object?> get json => <String, Object?>{'key': key, 'width': width, 'height': height};
}

/// Everything the card's screen can change, in the engine's own field names.
class CardForm {
  const CardForm({this.live = false, this.design = 'clean', this.accent = '#1F3A5F', this.text = const <String, String>{}, this.services = const <String>[], this.showAddress = false, this.hideEmail = false, this.picture});
  final bool live;
  final String design, accent;

  /// headline, area, hours, person, role, phone, whatsapp, email, website.
  final Map<String, String> text;
  final List<String> services;
  final bool showAddress, hideEmail;

  /// Their own printed card, for the look "own".
  final CardPhoto? picture;

  static const List<String> fields = <String>['headline', 'area', 'hours', 'person', 'role', 'phone', 'whatsapp', 'email', 'website'];
  String of(String k) => (text[k] ?? '').trim().replaceAll(RegExp(r'\s+'), ' ');

  /// Only what differs from what is on file; an emptied field is taken off.
  Map<String, Object?> changesFrom(CardForm saved) => <String, Object?>{
        if (live != saved.live) 'live': live,
        if (design != saved.design) 'design': design,
        if (accent != saved.accent) 'accentColour': accent,
        for (final k in fields)
          if (of(k) != saved.of(k)) k: of(k).isEmpty ? null : of(k),
        if (services.join('\n') != saved.services.join('\n')) 'services': services.isEmpty ? null : services,
        if (showAddress != saved.showAddress) 'showAddress': showAddress,
        if (hideEmail != saved.hideEmail) 'hideEmail': hideEmail,
        if (picture != null && picture!.key != saved.picture?.key) 'picture': picture!.json,
      };
}

/// One service on each line, as typed: tidied, without doubles.
List<String> servicesFrom(String typed) {
  final out = <String>[];
  for (final line in typed.split(RegExp(r'\r?\n'))) {
    final s = line.trim().replaceAll(RegExp(r'\s+'), ' ');
    if (s.isNotEmpty && !out.any((o) => o.toLowerCase() == s.toLowerCase())) out.add(s);
  }
  return out;
}

class CardStarter {
  const CardStarter(this.label, this.headline, this.services);
  final String label, headline;
  final List<String> services;
}

class CardState {
  const CardState({required this.name, required this.form, required this.mayChange, required this.hasAddress, required this.hasLogo, this.pinned = false, this.url, this.blocked, this.address, this.starters = const <CardStarter>[], this.designs = const <String, String>{}});
  final String name;
  final CardForm form;
  final bool mayChange, hasAddress, hasLogo;

  /// Directions go to an exact spot, not to whatever the map makes of the address.
  final bool pinned;

  /// Its address, when the card is on.
  final String? url;

  /// What is still missing before it can be sent, in the engine's words.
  final String? blocked;
  final String? address;
  final List<CardStarter> starters;
  final Map<String, String> designs;
}

({CardState? state, String? message}) parseCard(int status, Object? body) {
  if (body is! Map) return (state: null, message: null);
  final r = body['result'];
  if (status != 200 || body['status'] != 'ok' || r is! Map || r['card'] is! Map || r['settings'] is! Map) return (state: null, message: body['message'] is String ? body['message'] as String : null);
  final card = r['card'] as Map, s = r['settings'] as Map, shared = r['shared'] is Map ? r['shared'] as Map : const <Object?, Object?>{};
  String t(Object? v) => v is String ? v : '';
  List<String> list(Object? v) => v is List ? v.whereType<String>().toList() : <String>[];
  String? some(Object? v) => t(v).isEmpty ? null : t(v);
  return (
    state: CardState(
      name: t(card['name']),
      form: CardForm(
        live: s['live'] == true,
        design: some(s['design']) ?? 'clean',
        accent: some(shared['accentColour']) ?? '#1F3A5F',
        text: <String, String>{for (final k in CardForm.fields) k: t(const <String>['phone', 'email', 'website'].contains(k) ? shared[k] : s[k])},
        services: list(s['services']),
        showAddress: s['showAddress'] == true,
        hideEmail: s['hideEmail'] == true,
        picture: CardPhoto.from(s['picture']),
      ),
      mayChange: r['mayChange'] == true,
      hasAddress: r['hasAddress'] == true,
      hasLogo: card['logo'] is Map,
      pinned: card['pin'] is String,
      url: some(r['url']),
      blocked: some(r['blocked']),
      address: some(card['address']),
      starters: <CardStarter>[for (final x in r['starters'] is List ? r['starters'] as List : const <Object?>[]) if (x is Map && some(x['label']) != null) CardStarter(t(x['label']), t(x['headline']), list(x['services']))],
      designs: <String, String>{for (final x in r['designs'] is List ? r['designs'] as List : const <Object?>[]) if (x is Map && some(x['key']) != null) t(x['key']): t(x['words'])},
    ),
    message: null,
  );
}
