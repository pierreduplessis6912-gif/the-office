// Where something is (docs/decisions/on-the-map.md): an address in words, an exact spot, and the map for it. Pure: no widgets, no network.

/// An address in words, an exact spot ("latitude,longitude"), or both. [theirs]: the customer's own, for a job that has none.
class Place {
  const Place({this.address = '', this.pin, this.theirs = false});
  final String address;
  final String? pin;
  final bool theirs;
  bool get none => address.isEmpty && pin == null;

  static Place? read(Object? v) {
    if (v is! Map) return null;
    final p = Place(address: v['address'] is String ? v['address'] as String : '', pin: v['pin'] is String ? v['pin'] as String : null, theirs: v['theirs'] == true);
    return p.none ? null : p;
  }
}

/// The map with a pin on exactly this spot, or on what these words find.
Uri mapOf(String at) => Uri.https('www.google.com', '/maps/search/', <String, String>{'api': '1', 'query': at});
