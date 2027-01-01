// "Send it to Mrs Naidoo", under an answer that is a paper of its own (a statement): the message with it, on a card to check and change, by WhatsApp, by email or copied (letter_card.dart).
import 'package:flutter/material.dart';

import '../office_theme.dart';
import '../orb_answer.dart';
import 'letter_card.dart';

Future<void> showLetter(BuildContext context, OrbLetter letter, SendLetter send) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: OfficeColors.paper,
      builder: (c) => SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.viewInsetsOf(c).bottom),
          child: SingleChildScrollView(child: LetterCard(letter: letter, send: send)),
        ),
      ),
    );
