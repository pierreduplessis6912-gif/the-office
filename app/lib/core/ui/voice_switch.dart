// The switch for voice mode, wherever the orb is being talked to; never on the Home screen itself. Draws nothing where the phone has no voice.
import 'package:flutter/material.dart';

import '../office_theme.dart';
import '../voice_mode.dart';

class VoiceSwitch extends StatelessWidget {
  const VoiceSwitch({super.key, required this.voice, this.small = false, this.onTurnedOn});
  final VoiceMode? voice;

  /// Only the picture, for the small orb's panel.
  final bool small;
  final VoidCallback? onTurnedOn;

  void _flip() {
    voice!.flip();
    if (voice!.on) onTurnedOn?.call();
  }

  @override
  Widget build(BuildContext context) {
    final v = voice;
    if (v == null) return const SizedBox.shrink();
    return ListenableBuilder(
      listenable: v,
      builder: (_, __) {
        final icon = Icon(v.on ? Icons.volume_up : Icons.volume_off_outlined, size: small ? 18 : 20, color: v.on ? OfficeColors.orb : OfficeColors.quiet);
        final says = v.on ? 'Voice mode is on' : 'Voice mode is off';
        if (small) return IconButton(key: const Key('voice-switch'), tooltip: says, visualDensity: VisualDensity.compact, onPressed: _flip, icon: icon);
        return TextButton.icon(key: const Key('voice-switch'), onPressed: _flip, icon: icon, label: Text(says, style: TextStyle(fontSize: 14, color: v.on ? OfficeColors.orb : OfficeColors.quiet)));
      },
    );
  }
}
