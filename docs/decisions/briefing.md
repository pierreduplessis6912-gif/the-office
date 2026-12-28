> **Status:** real. **Verified:** 2026-12-28. **Owns:** worker/src/engine/briefing.ts, worker/src/engine/shortlist.ts, worker/src/engine/understand.ts.

# The model that knows the business

Built for job sentences, not staged. No real model has read one of them yet.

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
