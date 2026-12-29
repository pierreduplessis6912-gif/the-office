// Choosing one part of a question about the business (docs/decisions/insight.md): from a short list, one of the people on the books, or an amount.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../engine/engine_api.dart';

/// One of a few, from the bottom of the screen; null when nothing was chosen.
Future<T?> chooseOne<T>(BuildContext context, String title, List<(T, String)> from, {T? at}) => showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      backgroundColor: OfficeColors.daylight,
      builder: (c) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(c).height * 0.75),
          child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(20, 22, 20, 20), children: [
            Text(title, style: officeFigure(size: 21)),
            const SizedBox(height: 8),
            for (final (i, (v, words)) in from.indexed)
              InkWell(
                key: Key('choose-$i'),
                onTap: () => Navigator.of(c).pop(v),
                child: Container(
                  constraints: const BoxConstraints(minHeight: 52),
                  alignment: Alignment.centerLeft,
                  decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
                  child: Text(words, style: TextStyle(fontSize: 16, fontWeight: v == at ? FontWeight.w700 : FontWeight.w400, color: v == at ? OfficeColors.orb : OfficeColors.ink)),
                ),
              ),
          ]),
        ),
      ),
    );

/// The people on the books with one role, as the engine lists them.
Future<List<(int, String)>> peopleOf(EngineApi api, String role) async {
  try {
    final r = await api.read('/engine/parties?role=$role'), b = r.body, l = b is Map && b['result'] is Map ? (b['result'] as Map)['parties'] : null;
    return <(int, String)>[for (final p in l is List ? l : const <Object?>[]) if (p is Map) (p['ref'] is Map ? (p['ref'] as Map)['id'] as int? ?? 0 : p['id'] as int? ?? 0, '${p['name']}')]..removeWhere((p) => p.$1 == 0);
  } catch (_) {
    return const <(int, String)>[];
  }
}

/// An amount in rand, in cents; null when it was left.
Future<int?> chooseRand(BuildContext context, String title, String note) => showDialog<int>(context: context, builder: (_) => _Amount(title, note));

class _Amount extends StatefulWidget {
  const _Amount(this.title, this.note);
  final String title, note;

  @override
  State<_Amount> createState() => _AmountState();
}

class _AmountState extends State<_Amount> {
  final TextEditingController _typed = TextEditingController();
  bool _wrong = false;

  @override
  void dispose() {
    _typed.dispose();
    super.dispose();
  }

  void _done() {
    final n = int.tryParse(_typed.text.replaceAll(RegExp(r'[Rr\s,]'), ''));
    if (n == null || n < 1 || n > 1000000000) return setState(() => _wrong = true);
    Navigator.of(context).pop(n * 100);
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text(widget.title),
        content: TextField(key: const Key('choose-rand'), controller: _typed, autofocus: true, keyboardType: TextInputType.number, onSubmitted: (_) => _done(), decoration: InputDecoration(prefixText: 'R ', helperText: widget.note, helperMaxLines: 3, errorText: _wrong ? 'An amount in whole rand.' : null)),
        actions: [TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Not now')), FilledButton(key: const Key('choose-rand-done'), onPressed: _done, child: const Text('Work it out'))],
      );
}
