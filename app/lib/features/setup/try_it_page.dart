// What you can say (lib/data/try_it.dart): one list of examples from the engine. Day-one examples come first; the ones that appear as the business grows are marked "New". Nothing here records anything.
import 'package:flutter/material.dart';

import '../../data/try_it.dart';
import '../../engine/engine_api.dart';

class TryItPage extends StatefulWidget {
  const TryItPage({super.key, required this.api});
  final EngineApi api;

  @override
  State<TryItPage> createState() => _TryItPageState();
}

class _TryItPageState extends State<TryItPage> {
  List<TryItExample>? _items;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await widget.api.read('/engine/try-it');
      if (!mounted) return;
      setState(() {
        _items = parseTryIt(r.status, r.body);
        _failed = r.status != 200;
      });
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final items = _items;
    if (items == null && !_failed) return const Center(child: CircularProgressIndicator());
    if (items == null || items.isEmpty) {
      return const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('I could not load the examples just now.')));
    }
    final sorted = <TryItExample>[...items.where((e) => e.milestone == null), ...items.where((e) => e.milestone != null)];
    return ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 88), children: <Widget>[
      Text('Things you can say', style: Theme.of(context).textTheme.titleLarge),
      const SizedBox(height: 4),
      const Text('Tap the orb and say it in your own words. Anything that changes the books waits for your approval.'),
      const SizedBox(height: 12),
      for (final e in sorted)
        Card(child: ListTile(
          key: ValueKey<String>('tryit-${e.id}'),
          title: Text('“${e.say}”'),
          subtitle: Text(e.proposes ? 'Waits for your approval' : 'A question'),
          trailing: e.milestone == null ? null : const Chip(label: Text('New')),
        )),
    ]);
  }
}
