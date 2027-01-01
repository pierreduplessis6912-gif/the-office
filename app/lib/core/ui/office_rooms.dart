// The rooms behind Everything, as the app hands them to the home screen (a feature may not import another feature, so the joining is done in live_home.dart).
import 'package:flutter/widgets.dart';

import '../../engine/engine_api.dart';

/// What a room may ask the home screen to open.
class RoomWays {
  const RoomWays({required this.find, this.count, this.start});
  final VoidCallback find;

  /// The daily count, when the app has one.
  final VoidCallback? count;

  /// The list in the room to begin on.
  final String? start;
}

typedef RoomBuilder = Widget Function(EngineApi api, RoomWays ways);

class OfficeRooms {
  const OfficeRooms({required this.people, required this.quotes, required this.jobs, required this.marketing, required this.money, required this.stock, required this.inbox, required this.attention, required this.settings});
  final RoomBuilder people, quotes, jobs, marketing, money, stock, inbox, attention, settings;
}
