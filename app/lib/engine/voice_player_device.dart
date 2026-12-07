// The real speaker for kept voice notes, on the `audioplayers` package (voice_player.dart). It only plays the bytes the engine served; nothing is stored by the app.
import 'dart:typed_data';
import 'package:audioplayers/audioplayers.dart';

import 'voice_player.dart';

class DeviceVoicePlayer implements VoicePlayer {
  final AudioPlayer _player = AudioPlayer();

  @override
  Future<bool> play(List<int> bytes, {String mimeType = 'audio/mp4'}) async {
    try {
      await _player.play(BytesSource(Uint8List.fromList(bytes), mimeType: mimeType));
      return true;
    } catch (_) {
      return false;
    }
  }

  @override
  Future<void> stop() => _player.stop();

  @override
  Future<void> dispose() => _player.dispose();
}
