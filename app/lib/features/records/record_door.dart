// The door from a calendar entry to the thing it is about (Rooms, step 1): an invoice or a bill opens the engine's own record page, a job opens its job page. Nothing is worked out here; the pages read what the engine says. A kind with no page of its own gives null, and the caller falls back to Everything.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/ui/found_list.dart' show FoundDoor;
import '../../core/ui/papers_page.dart';
import '../../core/ui/room_page.dart';
import '../../data/finder.dart' show FoundRecord;
import '../../engine/assistant_model.dart' show JobEntry, parseJobList;
import '../../engine/engine_api.dart';
import '../../engine/item_page.dart';
import '../../engine/job_page.dart';
import '../../engine/pack_rooms.dart' show HistoryPage, InboxRoom;
import '../../engine/record_page.dart';

/// The page for one record, or null when there is no page for that kind.
typedef RecordDoor = Widget? Function(String kind, int id);

RecordDoor recordDoorFor(EngineApi api) => (String kind, int id) {
      if (id < 1) return null;
      if (kind == 'document' || kind == 'party') return RecordPage(api: api, kind: kind, id: id);
      if (kind == 'job') return JobDoor(api: api, id: id);
      return null;
    };

/// The page of anything Find can give back (docs/decisions/finding.md). Every kind has one: tools/engine-finder.test.js fails when the engine gives a kind that is not named here.
FoundDoor foundDoorFor(EngineApi api) => (FoundRecord r) => switch (r.kind) {
      'document' || 'party' || 'movement' => RecordPage(api: api, kind: r.kind, id: r.id),
      'job' => JobDoor(api: api, id: r.id),
      'item' => ItemPage(api: api, itemId: r.id, name: r.title),
      'lead' || 'case' || 'asset' => HistoryPage(api: api, kind: r.kind, id: r.id, name: r.title),
      'message' => RoomPage(name: 'Message', from: 'Back', tabs: [RoomTab('message', 'Message', (_) => PageTag.record('message', r.id, label: 'this message', child: InboxRoom(api: api, only: r.id)))]),
      'paper' => Builder(
          builder: (context) => PapersPage(
            api: api,
            only: r.id,
            onOpen: (kind, id) {
              final page = recordDoorFor(api)(kind, id);
              if (page != null) Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
            },
          ),
        ),
      _ => const Scaffold(backgroundColor: OfficeColors.daylight, body: Center(child: Text('This kind of record has no page yet.', key: Key('no-page')))),
    };

/// Asks the engine for one job by its number, whatever became of it, and shows its page.
class JobDoor extends StatefulWidget {
  const JobDoor({super.key, required this.api, required this.id});
  final EngineApi api;
  final int id;

  @override
  State<JobDoor> createState() => _JobDoorState();
}

class _JobDoorState extends State<JobDoor> {
  JobEntry? _job;
  bool _done = false;

  @override
  void initState() {
    super.initState();
    _find();
  }

  Future<void> _find() async {
    JobEntry? job;
    try {
      final r = await widget.api.read('/engine/jobs?id=${widget.id}&status=any');
      job = parseJobList(r.status, r.body)?.where((j) => j.id == widget.id).firstOrNull;
    } catch (_) {
      job = null;
    }
    if (!mounted) return;
    setState(() {
      _job = job;
      _done = true;
    });
  }

  @override
  Widget build(BuildContext context) {
    final j = _job;
    if (j != null) return JobPage(api: widget.api, job: j);
    return Scaffold(
      backgroundColor: OfficeColors.daylight,
      appBar: AppBar(backgroundColor: OfficeColors.daylight, elevation: 0),
      body: Center(child: Padding(padding: const EdgeInsets.all(28), child: Text(_done ? 'I could not find that job just now.' : 'One moment.', key: const Key('job-door-note'), textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, color: OfficeColors.quiet)))),
    );
  }
}
