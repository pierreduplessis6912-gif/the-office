// What voice mode needs to talk back, and nothing more (docs/decisions/orb-hearing.md): say this and tell me when you are done, or stop now. The real one is speech_output_device.dart; tests use a recorded one.

abstract class SpeechOutput {
  /// Says it. True when it was said to the end; false when it was stopped, or this phone cannot speak.
  Future<bool> say(String words);
  Future<void> stop();
}

/// Keeps the screen from going dark while a conversation is going on.
abstract class ScreenAwake {
  Future<void> keep(bool on);
}
