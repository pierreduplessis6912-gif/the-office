// The days of a job (lib/data/job_days.dart) are counted as the engine counts them: the same examples as tools/engine-job-days.test.js.
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/job_days.dart';

void main() {
  test('so many days of work end on the right day, over a weekend too', () {
    expect(<String>[jobEnd('2027-01-05', 3, false), jobEnd('2027-01-07', 3, false), jobEnd('2027-01-07', 3, true), jobEnd('2027-01-09', 2, false), jobEnd('2027-01-05', 1, false)], <String>['2027-01-07', '2027-01-11', '2027-01-09', '2027-01-11', '2027-01-05']);
    expect(<int>[jobDayCount('2027-01-08', '2027-01-12', false), jobDayCount('2027-01-08', '2027-01-12', true), jobDayCount('2027-01-09', null, false)], <int>[3, 5, 1]);
  });

  test('the days are said the way a person says them', () {
    expect(<String>[jobDaysWords('2027-01-05', null), jobDaysWords('2027-01-05', '2027-01-07'), jobDaysWords('2026-12-30', '2027-01-04'), jobDaysWords('2027-01-05', '2027-01-07', year: false), jobDaysWords('2027-01-05', '')], <String>['5 Jan 2027', '5 to 7 Jan 2027', '30 Dec to 4 Jan 2027', '5 to 7 Jan', '5 Jan 2027']);
  });

  test('a last day somebody chose on a Saturday stays until something is changed', () {
    final c = JobDaysChoice(from: '2027-01-07', to: '2027-01-09');
    addTearDown(c.dispose);
    expect(c.moved, <String, Object?>{'scheduledOn': '2027-01-07', 'endsOn': '2027-01-09'});
    c.step(-1);
    expect(c.moved, <String, Object?>{'scheduledOn': '2027-01-07', 'endsOn': '2027-01-08'});
    c.step(-1);
    expect(c.made, <String, Object?>{'scheduledOn': '2027-01-07'});
    expect(c.moved, <String, Object?>{'scheduledOn': '2027-01-07', 'endsOn': null});
  });
}
