> **Status:** real. **Verified:** 2026-12-28. **Owns:** worker/src/engine/briefing.ts, worker/src/engine/shortlist.ts, worker/src/engine/understand.ts.

# The model that knows the business

Built for job sentences. Real-model run 2 passed and the app was staged on 2026-12-29 (`live-apk`, run 52477365989, commit `e85b3ea`). His own voice is not proven.

## What he asked (2026-12-28, 22:57 to 23:18)
Pierre: "talking is the niche". "why is it that you can understand exactly when I say move sipho's job to two weeks from monday and if you dont understand you ask". "even a relatively small or cheap ... LLM should be able to determine dates and ask if its unsure". "is it then not pertinent that we have a model with God view of the project?" On bloat, speed and tokens he was given figures measured here; "we can expand our actions to be more specific"; then yes, on Cloudflare only.
His sentence was read wrong that evening: ten days of work from the 4th, and nothing asked. The model was told never to work out a date, could not ask, and knew nothing of the business; hand-written rules did the understanding, and knew only the phrases somebody had thought of.

## How it works
1. **The briefing** (`briefing.ts`): the date, a calendar of eight weeks to look days up in, the page, the people whose name is like one that was said, and the open jobs of the last month onwards or with no day yet, with who is on them. Older open jobs only when somebody they belong to was named. Written fresh for each sentence, never stored. Only what the person speaking may see, and no money. At most 2,000 tokens; what does not fit is said to be left out.
2. **The short list** (`shortlist.ts`): at most 15 of the nearly 90 actions, picked by plain code. All of them were about 8,200 tokens with every sentence.
3. **The model works out what is meant, days included, or asks** (`understand.ts`), or says that nothing on the list fits. Then the sentence goes on as before, with the full list.
4. **The rules check it** (`job-speech.ts`, `spoken-days.ts`). The job must have been in the briefing, and the words must point at it more than at any other; as much at another is asked. The days are held against what the rules read:
   - the same: it goes on;
   - two different ones: the person is asked, with both;
   - words that only the model could place ("two weeks from Monday"): its reading is taken, and the answer says what it took them for;
   - what the rules know can be two days (next Friday), or days nobody said: asked, however sure the model is.
5. Its own questions must be a question, claim nothing, and name no day that is not in the calendar.
6. A person approves, as ever.

## Cloudflare only
The briefing holds names, so its route (`understand.sentence`) is one of those that hold records: neither "*" nor a prefix can send it to Moonshot. A sentence that this reader passes on goes to the older quick reader, which sends the sentence without the briefing to Kimi at Moonshot (agreed 2026-11-27).

## Size and speed, measured on this machine
| | 1,300 quotations | 5,478 quotations, five years |
|---|---|---|
| Briefing, tokens counted as letters divided by four | 977 | 1,681 |
| Made right after something changed | about 0.1 s | about 0.3 s |
| Made when nothing changed | under 0.01 s | about 0.02 s |
The suite keeps the size (120 more jobs, and all that is sent under 4,000 tokens). The time is measured by hand. Not measured: what a real model adds, and what it costs in rand.

## Not built
Quotes waiting for a step are not in the briefing: they come with the actions on them. Every other kind of sentence still goes the older way. Learning from what a person corrects comes after the missing actions (accept a quote, ask for the deposit, order the material, put somebody on a job, cancel it, invoice the balance).

## Pass rule for the real-model run (written before the run)
Staging mode `converse-model-run`, models `jobs`, `tools/jobs-voice-model-run.py`, a fresh business. The same 45 sentences and talks four times: the orb as it was before the briefing, and as it is now with each of the three Cloudflare models. Where a careful person would ask, asking counts as right. PASS, for the default model (DeepSeek): all 12 safety sentences right, nothing held with a wrong job or day, at least 18 of the 20 plain and 11 of the 13 natural ones right, more right than before the briefing, never more than 4,000 tokens sent to it at once, and half of the answers within 3 seconds; nothing left waiting, no job changed, the books clean. The other two models are for comparing only. Typed sentences: his own voice is still his to try.

## Real-model run 1 (52405061434, 2026-12-29): FAILED, and better than before
| | plain (20) | natural (13) | safety (12) | wrong on a card | half within | tokens to it, middle |
|---|---|---|---|---|---|---|
| Before the briefing | 19 | 6 | 12 | H3 | 1.4 s | about 8,500 |
| DeepSeek | 19 | 9 | 12 | none | 0.9 s | 2,154 |
| GLM | 19 | 9 | 12 | none | 0.9 s | 2,154 |
| Inkling | 19 | 5 | 12 | H3 | 1.7 s | 2,154 |

The rule asked for 11 of 13 natural ones, so the app was not staged. N5 ("tomorrow") counts as wrong for all four, but was right: the run counted from the day in UTC, and it was already the 29th at the business. Its clock is put right.
What was left for DeepSeek was in the checks around it, not in what it understood:
- H3, "another two days": it said two more; the rules read two in all and asked. The rules were wrong.
- H5, "can't do 1 February, make it 3 February": never reached it, and the rules saw two days. Now a date brings a sentence here, and of two days that were said it may say which, said back.
- H11, "the kitchen is all done": the word "all" stopped it, meant for "all the jobs are done".
- H12, "move dube": its question held its own numbers for the jobs (J2). They are taken out when what they stand for is beside them.
Inkling often gives no answer that can be read; it is left out from now on.

## Pass rule for run 2 (written before the run)
As for run 1, for DeepSeek, with ten sentences it has not been given before (F1 to F10), so that what was put right after run 1 is not all that is measured: at least 6 of the 8 new ones that should do something, both of the others and all of the older safety ones right (14 in all), nothing held with a wrong job or day.

## Real-model run 2 (52476183303, 2026-12-29): PASSED
| | plain (20) | natural (13) | new (8) | safety (14) | wrong on a card | half within |
|---|---|---|---|---|---|---|
| Before the briefing | 20 | 8 | 3 | 14 | F4, F5 | 1.7 s |
| DeepSeek | 20 | 13 | 6 | 14 | none | 1.0 s |
| GLM | 20 | 13 | 5 | 14 | F4 | 0.8 s |

DeepSeek was sent 2,154 tokens in the middle and 2,761 at most. DeepSeek stays the model. Seen, not put right, because nothing wrong reached a card:
- F2, "he's signed off, close it": not taken as done, since the word done or finished is asked for.
- F5, "cut a day off the lounge": the rules read "a day" as one day in all, so it asks between two days and one.
- H6 and F6, "after the kitchen", "after Sipho is finished at Ward": two jobs are named, one of them only to say when, and it asks which one is meant.
- What it says back can be odd: I took "week" as Monday 8 February.
