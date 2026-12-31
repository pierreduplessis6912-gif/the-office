// The step a quote is at after it was made, and the one question that goes with it (after_yes_page.dart).
import '../../core/plain_words.dart';
import '../../data/after_yes.dart';
import '../../slice_model.dart' show randFromMinor;

enum YesStep { yes, deposit, send, material, order, job, days, open, said, paid, balance, wait, done }

/// [at] is the invoice it is about.
String? askOf(AfterYes y, YesStep step, YesInvoice? at) => switch (step) {
      YesStep.yes => y.asked?.saidYes ?? false ? 'They said yes' : 'Have they said yes?',
      YesStep.deposit => 'Ask for the deposit?',
      YesStep.send => at?.part == 'deposit' ? 'Send the deposit invoice?' : 'Send the invoice?',
      YesStep.said || YesStep.paid => 'Is ${randFromMinor(at?.outstandingMinor ?? 0)} in your bank?',
      YesStep.material => 'Order the material?',
      YesStep.order => 'Send the order?',
      YesStep.job => 'When is the work?',
      YesStep.days => 'Which days?',
      YesStep.open => 'The work is planned',
      YesStep.wait => 'Is the work finished?',
      YesStep.balance => y.started ? 'Ask for the last ${randFromMinor(y.leftMinor)}?' : 'Invoice all of it?',
      YesStep.done => null,
    };

/// Why it asks that now.
String? whyOf(AfterYes y, YesStep step) {
  final a = y.asked;
  if (step == YesStep.yes && a != null) {
    if (a.saidYes) return 'On the page you sent. Look at it and approve it.';
    final how = a.opened ? 'They opened the quote' : a.sent ? 'You sent the quote' : 'The quote was not sent from here yet';
    return '$how. It is of ${plain(a.on)}${a.over ? ', and it ran out' : ''}.${a.options > 1 ? ' It has two options, so open it to say which one.' : ''}';
  }
  // small things never hold up the money (Pierre, 2026-12-31): they go on the job as a snag
  if (step == YesStep.wait) return 'Its last day is here. A small thing that is left goes on the job as a snag, and does not hold up the money.';
  if (step == YesStep.balance && y.started) return 'The work is done.';
  return null;
}
