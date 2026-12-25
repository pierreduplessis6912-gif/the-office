// The one way the app writes a day, a moment, an amount and a unit (docs/decisions/screens.md). The engine keeps days as 2026-12-25 and moments in the world's clock; no person should have to read that.
const List<String> _months = <String>['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// "25 Dec 2026"; anything that is no day is given back as it is.
String dayWords(String iso) {
  final d = DateTime.tryParse(iso);
  return d == null ? iso : '${d.day} ${_months[d.month - 1]} ${d.year}';
}

/// "25 Dec 2026, 19:50" on the phone's own clock.
String momentWords(String iso) {
  final d = DateTime.tryParse(iso)?.toLocal();
  return d == null ? iso : '${d.day} ${_months[d.month - 1]} ${d.year}, ${'${d.hour}'.padLeft(2, '0')}:${'${d.minute}'.padLeft(2, '0')}';
}

final RegExp _moment = RegExp(r'\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z?'), _day = RegExp(r'(?<![\d/-])\d{4}-\d{2}-\d{2}(?![\d/-])'), _area = RegExp(r'(?<=(?:^|\d) )m([23])(?![\w²³])');

/// A sentence of the engine's with its days, moments and square metres written the way a person writes them.
String plain(String s) => s.replaceAllMapped(_moment, (m) => momentWords(m[0]!)).replaceAllMapped(_day, (m) => dayWords(m[0]!)).replaceAllMapped(_area, (m) => m[1] == '2' ? 'm²' : 'm³');

/// One of the engine's own short words as a choice a person reads: "EFT", "Bank charges".
String choiceWords(String s) => s == 'eft' ? 'EFT' : s.isEmpty ? s : '${s[0].toUpperCase()}${s.substring(1).replaceAll('_', ' ')}';
