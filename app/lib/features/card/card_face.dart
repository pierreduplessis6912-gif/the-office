// The card as it will look, drawn while the person changes it (docs/decisions/business-card.md). A likeness of the real page (worker/src/card-page.ts): the same three designs, in the same order. The buttons here are pictures, not buttons.
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../../data/business_card.dart';

Color cardColour(String hex) => Color(0xFF000000 | (int.tryParse(hex.replaceFirst('#', ''), radix: 16) ?? 0x1F3A5F));
Color inkOn(Color c) => c.computeLuminance() < 0.18 ? Colors.white : const Color(0xFF1C1917);

/// The first letters of the first two words, where there is no logo.
String cardLetters(String name) => name.split(RegExp(r'\s+')).map((w) => w.replaceAll(RegExp(r'[^\p{L}\p{N}]', unicode: true), '')).where((w) => w.isNotEmpty).take(2).map((w) => String.fromCharCode(w.runes.first).toUpperCase()).join();

class CardFace extends StatelessWidget {
  const CardFace({super.key, required this.name, required this.form, this.logo, this.photo});
  final String name;
  final CardForm form;
  final Uint8List? logo;

  /// Their own printed card, which then is the top of the page.
  final Uint8List? photo;

  @override
  Widget build(BuildContext context) {
    final accent = cardColour(form.accent), on = inkOn(accent), dark = form.design == 'dark', bold = form.design == 'bold';
    final body = dark ? on : const Color(0xFF1C1917), top = dark || bold ? on : body, strong = dark ? on : accent;
    final who = <String>[form.of('person'), form.of('role')].where((s) => s.isNotEmpty).join(', ');
    Widget button(String label, {bool main = false}) => Container(
          alignment: Alignment.center,
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: BoxDecoration(color: main ? strong : null, border: Border.all(color: strong, width: 1.4), borderRadius: BorderRadius.circular(10)),
          child: Text(label, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: main ? (dark ? accent : on) : strong)),
        );
    final phone = form.of('phone'), wa = form.of('whatsapp').isEmpty ? phone : form.of('whatsapp');
    final ways = <Widget>[
      if (phone.isNotEmpty) button('Call', main: true),
      if (wa.isNotEmpty) button('WhatsApp', main: phone.isEmpty),
      if (form.of('email').isNotEmpty && !form.hideEmail) button('Email'),
      if (form.of('website').isNotEmpty) button('Website'),
      if (form.showAddress) button('Directions'),
    ];
    final picture = logo;
    return Semantics(
      label: 'How your card looks',
      child: Container(
        key: const Key('card-face'),
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(color: dark ? accent : Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: const Color(0x14000000))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (photo != null) Image.memory(photo!, fit: BoxFit.fitWidth, gaplessPlayback: true) else Container(
            color: bold ? accent : null,
            padding: EdgeInsets.fromLTRB(20, 24, 20, bold ? 22 : 6),
            child: Column(children: [
              if (picture != null)
                Container(padding: dark || bold ? const EdgeInsets.all(10) : null, decoration: BoxDecoration(color: dark || bold ? Colors.white : null, borderRadius: BorderRadius.circular(12)), constraints: const BoxConstraints(maxHeight: 96, maxWidth: 220), child: Image.memory(picture, fit: BoxFit.contain))
              else
                CircleAvatar(radius: 36, backgroundColor: dark || bold ? on : accent, child: Text(cardLetters(name), style: TextStyle(fontFamily: 'Fraunces', fontSize: 26, fontWeight: FontWeight.w600, color: dark || bold ? accent : on))),
              const SizedBox(height: 14),
              Text(name.isEmpty ? 'Your business name' : name, textAlign: TextAlign.center, style: TextStyle(fontFamily: 'Fraunces', fontSize: 23, height: 1.2, fontWeight: FontWeight.w600, color: top)),
              if (form.of('headline').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(form.of('headline'), textAlign: TextAlign.center, style: TextStyle(fontSize: 15, color: top))),
              if (who.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(who, textAlign: TextAlign.center, style: TextStyle(fontSize: 14, color: top.withAlpha(215)))),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (var i = 0; i < ways.length; i += 2)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: i + 1 < ways.length ? Row(children: [Expanded(child: ways[i]), const SizedBox(width: 8), Expanded(child: ways[i + 1])]) : ways[i],
                ),
              button('Save to contacts'),
              if (form.services.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 16),
                  child: Wrap(alignment: WrapAlignment.center, spacing: 6, runSpacing: 6, children: [
                    for (final s in form.services) Container(padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5), decoration: BoxDecoration(color: (dark ? on : accent).withAlpha(dark ? 34 : 20), borderRadius: BorderRadius.circular(99)), child: Text(s, style: TextStyle(fontSize: 13, color: body))),
                  ]),
                ),
              for (final (label, value) in <(String, String)>[('Area', form.of('area')), ('Hours', form.of('hours')), ('Phone', phone)])
                if (value.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text.rich(TextSpan(children: [TextSpan(text: '$label\n', style: TextStyle(fontSize: 12, color: body.withAlpha(190))), TextSpan(text: value, style: TextStyle(fontSize: 14, color: body))]))),
            ]),
          ),
        ]),
      ),
    );
  }
}
