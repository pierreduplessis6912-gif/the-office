// A file kept with an inbox message: the picture or the PDF itself, and one tap to file it as a paper (docs/decisions/papers.md). The engine decides who may see it; showing it records nothing.
import 'package:flutter/material.dart';

import '../../engine/engine_api.dart';
import 'kept_file.dart';
import 'paper_button.dart';

class MessageFilePage extends StatefulWidget {
  final EngineApi api;
  final int messageId;
  final String title;
  final int? file;

  /// Set for a kind of file this phone cannot draw: it is said, and not downloaded.
  final String? cannotOpen;
  const MessageFilePage({super.key, required this.api, required this.messageId, required this.title, this.file, this.cannotOpen});

  @override
  State<MessageFilePage> createState() => _MessageFilePageState();
}

class _MessageFilePageState extends State<MessageFilePage> {
  late final Future<List<int>?> _bytes = widget.cannotOpen == null ? widget.api.messageFile(widget.messageId, file: widget.file) : Future<List<int>?>.value();

  @override
  Widget build(BuildContext context) {
    final cannot = widget.cannotOpen;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: cannot != null
          ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(cannot, key: const Key('message-attachment-note'), textAlign: TextAlign.center)))
          : FutureBuilder<List<int>?>(
              future: _bytes,
              builder: (c, snap) {
                if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator(key: Key('message-file-loading')));
                final bytes = snap.data;
                if (bytes == null || bytes.isEmpty) return const Center(child: Text('The file could not be shown.', key: Key('message-file-missing')));
                return Column(children: [
                  Expanded(child: KeptFile(key: const Key('message-file-image'), whole: true, load: () async => bytes)),
                  SafeArea(top: false, child: Padding(padding: const EdgeInsets.all(12), child: FileMessagePaper(api: widget.api, messageId: widget.messageId, file: widget.file))),
                ]);
              },
            ),
    );
  }
}
