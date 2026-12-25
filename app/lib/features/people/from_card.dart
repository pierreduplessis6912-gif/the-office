// Adding a customer or supplier from their business card (docs/decisions/papers.md, section 10): one photo, one card to check, one approval.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/paper_button.dart';
import '../../engine/engine_api.dart';

class FromCardForm extends StatelessWidget {
  const FromCardForm({super.key, required this.api, required this.onClose, this.role});
  final EngineApi api;
  final VoidCallback onClose;

  /// customer or supplier, when it was opened from that list.
  final String? role;

  @override
  Widget build(BuildContext context) => ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
        Align(alignment: Alignment.centerLeft, child: TextButton.icon(key: const Key('from-card-back'), onPressed: onClose, icon: const Icon(Icons.arrow_back), label: const Text('People'))),
        const SizedBox(height: 6),
        const Text('From a business card', style: TextStyle(fontFamily: 'Fraunces', fontSize: 24, fontWeight: FontWeight.w600, color: OfficeColors.ink)),
        const Padding(
          padding: EdgeInsets.only(top: 8, bottom: 18),
          child: Text('Photograph their card, and the back too if something is on it. I fill in who they are and how to reach them, and you check it before they are added. The photo stays with them.', style: TextStyle(fontSize: 15, height: 1.45, color: OfficeColors.quiet)),
        ),
        PaperButton(api: api, place: 'people:${role ?? 'any'}', words: 'Photograph their card', choose: 'Choose a photo', reading: 'Reading the card…', onDone: onClose),
      ]);
}
