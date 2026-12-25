// What the orb does without signal (docs/decisions/orb-hearing.md, section 5): the phone's own hearing usually goes through the network, so it must say so, and first try what the phone can hear by itself. Knows nothing about the plugin, so it is tested on its own.
import 'dart:async';
import 'dart:io';

/// There is no signal, and this phone cannot turn a voice into words by itself. The words can still be typed.
class NoSignalToHear implements Exception {
  const NoSignalToHear();
  @override
  String toString() => 'there is no signal, and this phone needs it to hear';
}

/// The recogniser heard nobody. Every other error means it could not listen at all.
bool nobodySpoke(String error) => error.contains('no_match') || error.contains('speech_timeout');

/// The recogniser could not reach the network.
bool networkFault(String error) => error.contains('network') || error.contains('server');

/// The languages to try without signal, in order: the one always used, the phone's own (null), and the English most phones carry.
List<String?> offlineLanguages(String? usual, {required String phoneLanguage}) => <String?>[if (usual != null) usual, null, if (phoneLanguage == 'en' && usual != 'en_US') 'en_US'];

/// True only when the phone says at once that it cannot find the address. A slow answer counts as signal, so nobody waits for this.
Future<bool> noSignal(String host, {Future<Object> Function(String)? find}) async {
  if (host.isEmpty) return false;
  try {
    await (find ?? InternetAddress.lookup)(host).timeout(const Duration(milliseconds: 500));
    return false;
  } on TimeoutException {
    return false;
  } catch (_) {
    return true;
  }
}
