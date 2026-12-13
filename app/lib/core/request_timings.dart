// How long each engine request took, per label, kept in memory and bounded, so a slow screen can be found by measuring instead of guessing (docs/decisions/app-architecture.md, speed rule 9). It
// records labels and milliseconds only: no body, no figure, no name.
class TimingSample {
  final String label;
  final int millis;
  const TimingSample(this.label, this.millis);
}

class RequestTimings {
  final int maxSamples;
  final List<TimingSample> _samples = <TimingSample>[];

  RequestTimings({this.maxSamples = 200});

  List<TimingSample> get samples => List<TimingSample>.unmodifiable(_samples);

  void record(String label, int millis) {
    _samples.add(TimingSample(label, millis));
    while (_samples.length > maxSamples) {
      _samples.removeAt(0);
    }
  }

  /// The slowest request seen for [label], or null when there is none.
  int? slowest(String label) {
    int? worst;
    for (final s in _samples) {
      if (s.label == label && (worst == null || s.millis > worst)) worst = s.millis;
    }
    return worst;
  }

  /// The middle value of the requests seen for [label], or null when there is none.
  int? median(String label) {
    final values = _samples.where((s) => s.label == label).map((s) => s.millis).toList()..sort();
    if (values.isEmpty) return null;
    return values[values.length ~/ 2];
  }
}
