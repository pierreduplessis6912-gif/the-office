// What the live app shows once signed in, put together in one place (a feature does not import another, so the joining lives here, beside live_main.dart): the orb loop is the front door, the earlier rooms are behind "Everything" until slice 3 rebuilds them, and both share one engine connection so a fresh Google sign-in for a money approval is asked for once.
import 'package:flutter/material.dart';

import 'core/config.dart';
import 'data/phone_alerts.dart';
import 'data/phone_alerts_platform.dart';
import 'data/phone_calendar.dart';
import 'data/phone_calendar_platform.dart';
import 'data/speech_input.dart';
import 'data/speech_input_device.dart';
import 'data/step_up.dart';
import 'engine/engine_live_home.dart';
import 'engine/http_engine_api.dart';
import 'engine/voice_recorder.dart';
import 'engine/voice_recorder_device.dart';
import 'features/finding/find_page.dart';
import 'features/money/money_page.dart';
import 'features/orb_loop/loop_screen.dart';
import 'features/quoting/quotes_page.dart';
import 'features/records/record_door.dart';

class LiveHome {
  VoiceRecorder? _recorder;
  SpeechInput? _speech;
  final PhoneAlerts _alerts = createPhoneAlerts();
  final PhoneCalendar _phoneCalendar = createPhoneCalendar();
  StepUp? _stepUp;
  String? _stepUpToken;

  HttpEngineApi _engine(String base, String token) {
    if (_stepUpToken != token) {
      _stepUp = StepUp(base, token);
      _stepUpToken = token;
    }
    return HttpEngineApi(baseUrl: base, sessionToken: token, stepUpPass: _stepUp!.pass);
  }

  Widget build(String token, VoidCallback onSignOut) {
    _recorder ??= DeviceVoiceRecorder();
    _speech ??= DeviceSpeechInput();
    Widget everything(BuildContext context) => EngineLiveHome(baseUrl: officeApiBase, sessionToken: token, onSignOut: onSignOut, voiceRecorder: _recorder, apiFactory: _engine);
    final api = _engine(officeApiBase, token);
    return LoopScreen(api: api, speech: _speech, alerts: _alerts, phoneCalendar: _phoneCalendar, everything: everything, record: recordDoorFor(api), quotes: (a) => QuotesPage(api: a), find: (_) => FindPage(api: api, door: foundDoorFor(api)), money: (_, onFind) => MoneyPage(api: api, door: foundDoorFor(api), onFind: onFind));
  }
}
