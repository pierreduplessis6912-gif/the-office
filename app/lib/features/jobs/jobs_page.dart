// The Jobs room: the jobs by when they are due, every job whatever became of it, who is off, and the vehicles and tools.
import 'package:flutter/material.dart';

import '../../core/ui/found_list.dart' show FoundDoor;
import '../../core/ui/room_page.dart';
import '../../data/jobs_now.dart' show JobsNowApi;
import '../../engine/engine_api.dart';
import '../../engine/jobs_room.dart';
import '../../engine/pack_rooms.dart' show AssetsRoom, CapacityRoom;
import 'jobs_now_list.dart';
import 'week_page.dart';

class JobsPage extends StatelessWidget {
  const JobsPage({super.key, required this.api, required this.door, this.start});

  /// The list to begin on.
  final String? start;
  final EngineApi api;
  final FoundDoor door;

  @override
  Widget build(BuildContext context) => RoomPage(name: 'Jobs', start: start, tabs: [
        if (api is JobsNowApi) RoomTab('jobs_now', 'Now', (_) => JobsNowList(api: api)),
        if (api is JobsNowApi) RoomTab('week', 'The week', (_) => WeekList(api: api)),
        RoomTab('jobs', 'All jobs', (_) => JobsRoom(api: api), all: (_) => FoundScroll(api: api, door: door, kind: 'jobs', box: 'A customer, an address or the work', empty: 'No jobs yet.'), allWords: 'Every job, cancelled ones too'),
        RoomTab('off', 'Who is off', (_) => CapacityRoom(api: api)),
        RoomTab('assets', 'Vehicles and tools', (_) => AssetsRoom(api: api), all: (_) => FoundScroll(api: api, door: door, kind: 'assets', empty: 'No vehicles or tools yet.'), allWords: 'Retired ones too'),
      ]);
}
