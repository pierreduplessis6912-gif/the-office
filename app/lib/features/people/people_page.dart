// The People room: customers and suppliers, leads, and service cases. Tapping one opens their page, with everything recorded with them.
import 'package:flutter/material.dart';

import '../../core/ui/found_list.dart' show FoundDoor;
import '../../core/ui/room_page.dart';
import '../../engine/engine_api.dart';
import '../../engine/pack_rooms.dart' show CasesRoom, LeadsRoom;
import '../../engine/party_form.dart';
import 'from_card.dart';

class PeoplePage extends StatelessWidget {
  const PeoplePage({super.key, required this.api, required this.door, required this.addList, this.start});

  /// The list to begin on.
  final String? start;
  final EngineApi api;
  final FoundDoor door;

  /// The screen for adding a whole list at once, handed in by the app.
  final WidgetBuilder addList;

  @override
  Widget build(BuildContext context) {
    Widget people(BuildContext c, String? role) => FoundScroll(
          api: api,
          door: door,
          kind: 'people',
          role: role,
          box: 'A name, phone number or email',
          empty: 'Nobody here yet.',
          actions: [
            ('New customer or supplier', () => openForm(c, (close) => PartyForm(api: api, onClose: close))),
            ('From a business card', () => openForm(c, (close) => FromCardForm(api: api, role: role, onClose: close))),
            ('Add a list', () => Navigator.of(c).push(MaterialPageRoute<void>(builder: addList))),
          ],
        );
    return RoomPage(name: 'People', start: start, tabs: [
      RoomTab('people', 'Everyone', (c) => people(c, null)),
      RoomTab('customers', 'Customers', (c) => people(c, 'customer')),
      RoomTab('suppliers', 'Suppliers', (c) => people(c, 'supplier')),
      RoomTab('leads', 'Leads', (_) => LeadsRoom(api: api), all: (_) => FoundScroll(api: api, door: door, kind: 'leads', empty: 'No leads yet.'), allWords: 'Won and lost ones too'),
      RoomTab('cases', 'Service cases', (_) => CasesRoom(api: api), all: (_) => FoundScroll(api: api, door: door, kind: 'cases', empty: 'No service cases yet.'), allWords: 'Resolved ones too'),
    ]);
  }
}
