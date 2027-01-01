// "Show the work at Mrs Naidoo?" from Today: reads how it stands, and opens the post. When it may not be shown any more, it says so.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../data/sign_off.dart';
import '../../engine/engine_api.dart';
import 'post_page.dart';

class ShowWorkPage extends StatefulWidget {
  const ShowWorkPage({super.key, required this.api, required this.jobId});
  final EngineApi api;
  final int jobId;

  @override
  State<ShowWorkPage> createState() => _ShowWorkPageState();
}

class _ShowWorkPageState extends State<ShowWorkPage> {
  late final Future<SignOff?> _work = _read();
  Future<SignOff?> _read() async {
    try {
      final r = await (widget.api as SignOffApi).jobSignOff(widget.jobId);
      return parseSignOff(r.status, r.body);
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<SignOff?>(
        future: _work,
        builder: (_, s) {
          final w = s.data;
          if (w != null && w.show == true && w.after.isNotEmpty) return PostPage(api: widget.api, work: w);
          return Scaffold(
            backgroundColor: OfficeColors.daylight,
            appBar: AppBar(title: const Text('Show this work')),
            body: Center(child: s.connectionState != ConnectionState.done ? const CircularProgressIndicator() : Padding(padding: const EdgeInsets.all(24), child: Text(w == null ? 'I could not read it just now. Check your signal and try again.' : 'These photos may not be shown now.', key: const Key('show-not'), textAlign: TextAlign.center))),
          );
        },
      );
}
