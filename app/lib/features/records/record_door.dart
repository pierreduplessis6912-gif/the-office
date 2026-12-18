// The door from a calendar entry to the thing it is about (Rooms, step 1): an invoice or a bill opens the engine's own record page, a job opens its job page. Nothing is worked out here; the pages read what the engine says. A kind with no page of its own gives null, and the caller falls back to Everything.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../engine/assistant_model.dart' show JobEntry, parseJobList;
import '../../engine/engine_api.dart';
import '../../engine/job_page.dart';
import '../../engine/record_page.dart';

/// The page for one record, or null when there is no page for that kind.
typedef RecordDoor = Widget? Function(String kind, int id);

RecordDoor recordDoorFor(EngineApi api) => (String kind, int id) {
      if (id < 1) return null;
      if (kind == 'document' || kind == 'party') return RecordPage(api: api, kind: kind, id: id);
      if (kind == 'job') return JobDoor(api: api, id: id);
      return null;
    };

/// Finds one job in the engine's jobs list (open ones first, then finished ones) and shows its page.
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

  Future<JobEntry?> _in(String? status) async {
    final r = await widget.api.jobs(status: status);
    final rows = parseJobList(r.status, r.body);
    if (rows == null) return null;
    for (final j in rows) {
      if (j.id == widget.id) return j;
    }
    return null;
  }

  Future<void> _find() async {
    JobEntry? job;
    try {
      job = await _in(null) ?? await _in('done');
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
