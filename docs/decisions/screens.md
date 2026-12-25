> **Status:** unaudited. **Verified:** 2026-12-25 (against the pictures on the branch `screens`, `app/test/plain_words_test.dart`; not on a real phone). **Owns:** `app/test_screens/`, `tools/screens/`, `.github/workflows/screens.yml`, `app/lib/core/plain_words.dart`, `app/lib/core/ui/chip_line.dart`, `app/lib/core/ui/day_field.dart`, `app/lib/core/ui/record_facts.dart`.

# Screens: every page is looked at

Pierre, 2026-12-25: "prioritize look and feel, user experience and reliabilty". On his "Yes" (19:39): pictures of every main screen, looked at before each staging run.

## The pictures

Any push that touches the app's screens draws them (`Screens` in GitHub Actions). The real app talks to the real engine holding a made-up office (`tools/screens/office.js`), on three phones: small, large, and one with the letters turned up. The sheets land on the branch `screens`; nothing is deployed. The run fails when a page is too wide or too tall for a phone, after saving the sheets.

Before staging is asked for: fetch that branch, look at every sheet that changed, and say what was seen. A new page or form adds its scene in `app/test_screens/screens_test.dart`.

What pictures cannot show: how it feels under a thumb, speed, sound, the camera and his real records.

## One look

- Colours come from the theme (`office_theme.dart`): paper, ink, the orb's red, and a light red for what is chosen. Nothing uses the framework's own lilac.
- The way back is one line at the top with an arrow. A record's name is said once, as its heading.
- Choices sit on one line that slides, the chosen one in sight (`ChipLine`), so the list itself is on the first screen.
- What can be started has words, not a bare plus.
- A figure stands on the right; a few words about a row stand under it and are never cut off (`RoomRow`).

## One way to write things

`plain_words.dart`: 25 Dec 2026, never 2026-12-25; a moment on the phone's own clock; m²; EFT. Amounts are R10,695.00 everywhere, the engine's own sentences too. A day in a form is chosen on the calendar (`DayField`), never typed. "Today" and "yesterday", never "0 days ago"; nothing is listed as zero.

## Bookkeeping comes second

A record shows what a person looks for first; how a bill was matched, what may be claimed and empty amounts are under "More details" (`RecordFacts`). Nothing is left out, and something missing (tax particulars, for one) stays in front. What happened reads "Credit note made, 25 Dec 2026, 17:50 by …", one name when the same person asked and approved.
