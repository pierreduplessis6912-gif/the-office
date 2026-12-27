// Settings: how the business is set up (its look, its team, its words), the daily summary on this phone, and signing out. The pages themselves are handed in by the app.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/room_page.dart';
import '../../core/ui/room_row.dart';
import '../../data/push_news.dart';
import '../../engine/assistant_model.dart' show parseAttention;
import '../../engine/daily_summary.dart';
import '../../engine/engine_api.dart';
import 'news_rows.dart';

class SettingsEntry {
  const SettingsEntry(this.label, this.page, {this.note});
  final String label;
  final String? note;
  final WidgetBuilder page;
}

class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key, required this.api, required this.entries, required this.summary, required this.baseUrl, required this.onSignOut, this.news});
  final EngineApi api;
  final List<SettingsEntry> entries;
  final DailySummary summary;
  final String baseUrl;
  final VoidCallback onSignOut;

  /// Being told when a customer says yes; null where there is no phone to tell.
  final PushNews? news;

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  bool _on = false;

  @override
  void initState() {
    super.initState();
    _read();
  }

  Future<void> _read() async {
    if (!widget.summary.supported) return;
    final on = await widget.summary.isOn();
    if (mounted) setState(() => _on = on);
  }

  void _say(String words) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(words)));

  Future<void> _switch(bool want) async {
    var on = false;
    if (want) {
      on = await widget.summary.turnOn(widget.baseUrl);
    } else {
      await widget.summary.turnOff();
    }
    if (!mounted) return;
    setState(() => _on = on);
    if (want && !on) _say('Notifications are not allowed for this app, so the daily summary stays off.');
  }

  Future<void> _test() async {
    SummaryMessage message;
    try {
      final r = await widget.api.attention();
      message = testSummaryMessage(parseAttention(r.status, r.body));
    } catch (_) {
      message = testSummaryMessage(null);
    }
    final shown = await widget.summary.showNow(message);
    if (mounted) _say(shown ? 'Test notification sent.' : 'Notifications are not allowed for this app. Allow them in the phone settings.');
  }

  /// Signing out ends the daily summary on this phone, and leaves no page of the business open behind it.
  void _signOut() {
    if (widget.summary.supported) widget.summary.turnOff();
    widget.news?.leave();
    Navigator.of(context).popUntil((r) => r.isFirst);
    widget.onSignOut();
  }

  @override
  Widget build(BuildContext context) => PageTag.room('settings', label: 'the settings', child: Scaffold(
        backgroundColor: OfficeColors.daylight,
        body: SafeArea(
          child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
            Crumb(path: const <String>['Everything', 'Settings'], onBack: (_) => Navigator.of(context).maybePop()),
            const SizedBox(height: 10),
            for (final e in widget.entries)
              RoomRow(label: e.label, note: e.note, onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RoomPage(name: e.label, from: 'Settings', tabs: [RoomTab('page', e.label, e.page)])))),
            if (widget.news != null) NewsRows(news: widget.news!),
            if (widget.summary.supported) ...[
              SwitchListTile(key: const Key('settings-summary'), contentPadding: EdgeInsets.zero, title: const Text('Daily summary at 06:00'), subtitle: const Text('A notification saying what needs your attention.'), value: _on, onChanged: _switch),
              RoomRow(label: 'Send a test notification', onTap: _test),
            ],
            RoomRow(label: 'Sign out', onTap: _signOut),
          ]),
        ),
      ));
}
