// Units as people write them: m² and not m2, one roll and two rolls.
/// The unit as a person writes it: m2 is m².
String unitWord(String u) => u == 'm2' ? 'm²' : u == 'm3' ? 'm³' : u;

/// The unit for so many of it (thousandths).
String many(String unit, int milli) {
  final u = unit.length <= 2 || unit.contains(RegExp(r'[²³/]')) ? unit : unit.toLowerCase();
  if (milli == 1000 || u.length <= 2 || u.contains(RegExp(r'[²³/]')) || u.endsWith('s')) return u;
  return u.endsWith('x') || u.endsWith('ch') || u.endsWith('sh') ? '${u}es' : '${u}s';
}
