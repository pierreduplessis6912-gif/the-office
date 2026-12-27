// Settings: being told when a customer says yes, also with the app closed (data/push_news.dart), and a test of it. Nothing at all where it cannot work.
import 'package:flutter/material.dart';

import '../../core/ui/room_row.dart';
import '../../data/push_news.dart';

class NewsRows extends StatelessWidget {
  const NewsRows({super.key, required this.news});
  final PushNews news;

  @override
  Widget build(BuildContext context) {
    void say(String words) => ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(words)));
    Future<void> turn(bool want) async {
      final done = await news.turn(want);
      if (want && !done && context.mounted) say('That did not work. Allow notifications for The Office in the phone settings, then try again.');
    }

    Future<void> test() async {
      final problem = await news.test();
      if (context.mounted) say(problem ?? 'Close the app now. The test comes in about ten seconds.');
    }

    return ListenableBuilder(
      listenable: news,
      builder: (_, __) => !news.available
          ? const SizedBox.shrink()
          : Column(children: [
              SwitchListTile(key: const Key('settings-news'), contentPadding: EdgeInsets.zero, title: const Text('When a customer says yes'), subtitle: const Text('A notification straight away, also when the app is closed'), value: news.on, onChanged: turn),
              if (news.on) RoomRow(label: 'Test it with the app closed', onTap: test),
            ]),
    );
  }
}
