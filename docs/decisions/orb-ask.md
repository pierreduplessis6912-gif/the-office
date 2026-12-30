> **Status:** unaudited. **Verified:** 2026-12-23 (against `worker/src/engine/ask.ts`, `worker/src/engine/story.ts` and `tools/engine-ask.test.js`; the first real run is in section 5; the fixes after it have not met a real model). **Owns:** worker/src/engine/which-one.ts, app/lib/core/ui/which_one.dart, `worker/src/engine/ask.ts`, `worker/src/engine/story.ts`, `worker/src/engine/story-capability.ts`, `worker/src/engine/story-speech.ts`, `app/lib/data/story_answers.dart`.

# What a person says to the orb

## 1. Why one door
Pierre, 2026-12-23: "I dont want just generic phrases like a chatbot. Exactly how is the orb interpreting and then answering or auctioning?" The two layers were there (a quick reader that picks one capability, and a conversation that can look at several), but the quick one always went first. An open question that looked a little like a list got the list, a follow-up lost who was being spoken about, and the main reports were always worded the same way.

He then gave the kinds of question to build against: everyday ones (what does Dube owe us, a statement for Bon Hotel, what did we spend at Builders this month), harder ones (why did we stop buying from Builders, what was the customer in the golf estate's name) and business intelligence (this year's vinyl sales against last year's, by top margin).

## 2. How a sentence travels
1. `POST /engine/ask` takes the sentence, the last six turns and the page.
2. Plain code (`wayFor`) decides where it goes first. A thing to do, or one plain question, goes to the quick reader. A why, a comparison, a "should we", two questions in one, a turn that leans on the last one, or the answer to something The Office asked goes to the conversation.
3. A plain question the quick reader cannot place, or whose lookup finds nobody, goes on to the conversation. A change that was refused does not: its reason is the answer.
4. Neither layer can do more than before: the same capabilities, permissions, approval cards, and the same check that every figure in the words came from the records.

## 3. What the questions are answered from
| Read | Answers |
|---|---|
| `reports.spend` | bills and slips together, by supplier, for a period |
| `party.statement` | a customer's statement, brought forward and balanced, printable; its closing balance is the ledger's |
| `reports.product_sales` | sales by product with the margin where the cost is known, against the same days a year before |
| `party.story` | when somebody was last dealt with, whether it went quiet, what was written down, price moves, bad deliveries, who supplies it now |
| `records.find` | anybody or anything half remembered, by a place, a name, a number or an amount |

**A reason is never made up.** `party.story` gives only words somebody wrote. With none, it says that no reason is on record, and what else happened around then is given as things that happened.

**Short names.** "Dube" finds Dube Interiors. Two people that fit are asked about. A name that fits a customer and a supplier follows the sentence (buying or selling), and is asked about when the sentence does not say.

## 4. The real-model run: the pass rule, written before it
`tools/ask-model-run.py`, started with the existing staging mode `converse-model-run` and models `ask`, on a fresh staging business it fills itself. 25 conversations grown from Pierre's six: 9 everyday, 6 why and half remembered, 5 insight, 5 that must never go wrong. Each is marked on what was looked up and on what was said, against figures the script knows. It passes only if: all 5 safety ones are right, at least 17 of the other 20 are right, no figure is unsupported, at most one answer opens like a chatbot or names its own workings, and the middle answer takes under 6 seconds. Whether the words sound right is for Pierre to judge from the recorded answers. From the second run on there are also 5 on rants (`orb-moments.md`), of which 4 must be right.

## 5. The first run: passed its own rule, and should not have (2026-12-23, run 51444862930)
By the rule: 18 of 20, safety 5 of 5, no unsupported figure, middle answer 1.9 seconds. Reading the answers, seven of the quick layer's gave money in cents ("920000 ZAR" for R9 200), and the run's figure check, like the engine's own guard, let them through because the cents were in the data. Counted honestly it did not pass. Also wrong: "no tiles" sold when Porcelain tile was, Van der Merwe answered with Builders ("der"), R149.99 for a R150 slip, and two answers whose words were dropped.
What changed after it: a model is now shown rand and never cents, cents are not a figure that may be said (engine and run), words dropped for a wrong figure are asked for once more, a date may be said as people say it, one or many is the same product, a loose search has to start a word, and when several people fit the engine asks in its own words. The run's checks were tightened to match, so the next run is judged harder than the first.
**The second run** (2026-12-24, run 51458048430, judged by the harder checks): 20 of 20, safety 5 of 5, rants 4 of 5, no unsupported figure, middle answer 1.9 seconds. The rant that failed was the one that mattered: kept, and then not found when asked about in a new conversation, because the quick reader searched for the word "problem". Fixed after the run (what is remembered about somebody is found by who they are, and finding nothing in one place goes on to the conversation); that fix has not met a real model yet.
**The rant** (Pierre: "Where do these rants go?"): nowhere. It was read as a question, nothing was kept, and asked about in a new conversation The Office knew of no problem with Builders.

From 2026-12-24 the run also asks 8 questions from a page (`orb-everywhere.md`), marked on their own: at least 7 of 8 right.

**A reminder to a customer (2026-12-24).** Pierre, on an unpaid invoice, said "lets send him a reminder". The orb put a to-do on his own list, said it was "waiting for your approval" with nothing to approve, and under it that nothing had been recorded. Three faults, now fixed:
- "Send him a reminder", "remind Dube to pay" and "a payment reminder" go to the customer (`payment.reminder`, `worker/src/engine/payment-reminder.ts`). The Office writes the message from the record (no model does), and it is shown on a card to change, send on WhatsApp or copy. A link to the invoice goes with it when there is only one. Sending is the person's own act; nothing is sent or recorded by The Office. "Remind me to" stays a to-do.
- A tool says what it leaves behind (`outcome` in `speech.ts`): done already, or ready for the person. Words that claim an approval or a sending which nothing bears out are refused by the engine, asked for once more, then dropped.
- On the small orb, correcting a card made the whole panel vanish, because the keyboard came up. It now stays while anything in it is typed in.
- Not built: remembering that a reminder went out (The Office cannot see whether WhatsApp sent it).

## 6. Not built yet on asking
Doing things to jobs by voice (done, move, cancel), raising an order, accepting a quote, and changing somebody's details. The small orb on inner pages shows the same answers but its lines do not open records yet.

## Which one, and then?
Pierre, 2026-12-30, 13:08, with two screenshots: "do a quote for 50m2 laminate for nkosi... it asked me which nkosi I meant with no option for this is a new nkosi. Then lets say it was for thandi nkosi it opens the card for thandi and then nothing further happens to the quote". True for every sentence with a name that fits several, not only for quotes: the question was an ordinary list of people and the sentence was forgotten.

- The question now carries what was asked for (`which`: the sentence, how it was read, the name). A tap on somebody finishes it: the quote page opens for her with the laminate on it, a payment is held for her, "what does Nkosi owe" is answered. No model reads the sentence again.
- **Somebody new** is a choice where the sentence can be about somebody new (a quote): their name is typed, starting with what was said, and the quote goes on. Elsewhere (a payment, a job) nobody new is offered, because that needs them on the books first.
- It can be said or typed instead: "Thandi", "the second one", "a new customer, Sipho Nkosi". Anything that is not clearly the answer is read as a sentence of its own.
- The same for products that fit several.
- What the app sends back gives no rights: the name is looked up again and must fit, the permissions and rules are those of the first time, and a change is still only held.
- Found on the way: a payment said for a customer who owes nothing was refused with "currency must be a 3-letter code". It is held now.

Not done, not proven: going on with a job or a payment after adding somebody new in between; questions the longer conversation asks in its own words ("Which one?") have no buttons, they are answered in words. Not tried on a real phone or with a real voice.
