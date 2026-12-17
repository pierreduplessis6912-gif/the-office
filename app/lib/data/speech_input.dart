// What the orb needs from speech recognition, and nothing more: listen until the person stops, and hand back the words. The screen knows nothing about the plugin, so it is tested with a recorded one; the real one is speech_input_device.dart.
abstract class SpeechInput {
  /// Listens until the person pauses or [stop] is called. The words heard, or null when nothing was heard or the microphone cannot be used.
  Future<String?> listen();

  /// Ends the listening now; the words so far are what [listen] returns.
  Future<void> stop();
}
