// Says "something was just recorded" so the page the person is on can read itself again (docs/decisions/approval-cards.md, section 6). It carries no data: a page asks the engine what is true now.
import 'package:flutter/widgets.dart';

class RecordsChanged extends ChangeNotifier {
  RecordsChanged._();
  static final RecordsChanged instance = RecordsChanged._();
  void tell() => notifyListeners();
}

/// A page that reads itself again when something was recorded while it was open.
mixin ReloadOnChange<T extends StatefulWidget> on State<T> {
  void reload();

  void _changed() {
    if (mounted) reload();
  }

  @override
  void initState() {
    super.initState();
    RecordsChanged.instance.addListener(_changed);
  }

  @override
  void dispose() {
    RecordsChanged.instance.removeListener(_changed);
    super.dispose();
  }
}
