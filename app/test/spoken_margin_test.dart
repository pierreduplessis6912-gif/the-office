// What a person says to the margin dial (lib/data/spoken_margin.dart). Pinned: an absolute margin ("make it 30 percent", "take it down to 25"), a step from where the dial is ("add five points", "down 3"), going back to the quoted margin,
// number words, and plain answers when no number was heard or the dial cannot go there. No network, no phone.
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/spoken_margin.dart';

double? _m(String s, {double current = 37.2, double? quoted = 37.2}) => understandMargin(s, current: current, quoted: quoted).margin;

void main() {
  test('an absolute margin', () {
    expect(_m('make it 30 percent'), 30);
    expect(_m('Make it thirty percent'), 30);
    expect(_m('set it to 42.5'), 42.5);
    expect(_m('take it down to 25'), 25);
    expect(_m('make it 33%'), 33);
    expect(_m('thirty five percent'), 35);
  });

  test('a step from where the dial is', () {
    expect(_m('add five points', current: 30), 35);
    expect(_m('up by 2', current: 30), 32);
    expect(_m('take it down 3', current: 30), 27);
    expect(_m('lower it by five', current: 30), 25);
  });

  test('back to the quoted margin', () {
    expect(_m('match the quote', current: 20, quoted: 37.22), 37.2);
    expect(understandMargin('match the quote', current: 20, quoted: null).say, isNotNull);
  });

  test('plain answers when it cannot', () {
    expect(understandMargin('hello there', current: 30, quoted: 30).say, contains('did not catch'));
    expect(understandMargin('', current: 30, quoted: 30).say, isNotNull);
    expect(understandMargin('make it 80 percent', current: 30, quoted: 30).say, contains('60'));
    expect(understandMargin('down by 50', current: 30, quoted: 30).say, contains('below'));
  });
}
