> **Status:** unaudited. **Verified:** 2027-01-01 (against `app/lib/data/mail.dart`, `app/lib/engine/print_button.dart` and `app/test/print_button_test.dart`). **Owns:** `app/lib/data/mail.dart`, `app/lib/core/ui/send_paper.dart`, `app/lib/core/ui/letter_card.dart`.

# Sending: WhatsApp, email or copied

## 1. What Pierre asked
2027-01-01, 13:25: "Before we stage we need an email option for correspondence". Until then everything that went out went by WhatsApp or by copying a link.

## 2. How a mail goes
- From the person's own mail app and their own address. The Office fills in who it is to, what it is about, the words and the PDF; the person presses send there. Answers come to their own mailbox. So no address has to be connected, nothing leaves without a person, and The Office cannot know whether it was sent.
- Wherever something could be sent: quotations, invoices, credit notes and orders to suppliers (the send screen), the message that goes with a finished job, a reminder to pay, and the business card. A statement could only be opened before; it can now be sent, by mail or through the phone's share screen.
- The link goes in the mail as well, because saying yes to a quotation, saying that an invoice is paid and signing off the work all happen on its page.
- The PDF is fetched as the member's own ten-minute print, never through the customer's link: that would be counted as the customer opening it.
- When the PDF cannot go along the mail still opens with the link, and the app says so. A statement has no link, so without its PDF nothing is opened.
- Somebody with an address and no number has email first. With no address saved the mail opens without one, and the send screen says where to add it. An address on somebody's page opens a new mail to them.

## 3. Not built
- Mail sent by The Office itself, from an address of the business: it needs a mail service, records on the business's domain, and a rule for what may go out.
- Answers coming into The Office: the email door (`email-adapter.md`) is built and parked.
- Email for the shopping list, which goes to somebody on the road.
