// What the inbox needs to play back a kept voice note, and nothing more: play these bytes, stop. The screen knows nothing about packages, so it is tested with a recorded player; the real one is
// lib/engine/voice_player_device.dart, put in place by main.dart. Playing records nothing and sends nothing.
abstract class VoicePlayer {
  /// Plays the recording. False when it cannot be played here.
  Future<bool> play(List<int> bytes, {String mimeType = 'audio/mp4'});
  Future<void> stop();
  Future<void> dispose();
}

class NoVoicePlayer implements VoicePlayer {
  const NoVoicePlayer();
  @override
  Future<bool> play(List<int> bytes, {String mimeType = 'audio/mp4'}) async => false;
  @override
  Future<void> stop() async {}
  @override
  Future<void> dispose() async {}
}

/// Makes the player for one playback screen. main.dart sets the real one; until then (and in tests that do not care) nothing can be played and the screen says so.
VoicePlayer Function() voicePlayerFactory = () => const NoVoicePlayer();
