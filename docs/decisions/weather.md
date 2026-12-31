> **Status:** unaudited. **Verified:** 2027-01-01 (against `worker/src/engine/weather.ts`, `tools/engine-weather.test.js` and `app/test/weather_test.dart`). **Owns:** `worker/src/engine/weather.ts`, `worker/src/engine/weather-speech.ts`, `app/lib/data/weather.dart`, `app/lib/core/ui/weather_days.dart`, `app/lib/features/weather/weather_page.dart`, `app/lib/features/orb_loop/today_weather.dart`.

# The weather, and work outside

## 1. Where it comes from, and what goes out
Pierre, 2026-12-31: "internet for things like the weather etc." It comes from MET Norway, which is free for a business too and asks for its name to be shown and for a caller to say who it is. Only a spot rounded to two decimals (about a kilometre) goes out: no name, no address, no job. The place is the business's own spot on the map; a job more than about ten kilometres away with its own spot is looked at there, three such places at most.
- It is kept in memory until MET says there is something newer (at least ten minutes, at most two hours), never in the books.
- When MET does not answer, what was fetched is used for six hours with its time beside it; after that The Office says it does not know.
- With no spot for the business nothing is asked of anybody, and the page leads to where to put it.

## 2. What is said
- The coming seven days, by the days here. Rain counts for work outside only between six and six.
- A job is outside when its own words say so (deck, paving, roof, gutter, fence, pool, exterior and the like). Any other job is taken as inside and nothing is said of it.
- A job outside on a day with two millimetres or more is said, with the first dry days as long as the job on which whoever does it has nothing else. No weekend is offered unless the job works weekends. Moving it is the ordinary change of days, held and approved. A job that has begun is only mentioned.
- On Today it is a few words beside the date, and one amber card for a wet job. Today never waits for it.
- It can be asked: "What is the weather this week?", "Will it rain on Thursday?"

## 3. Not built
- Wind, and heat for glue. Saying in Settings which kinds of work are outside. A message to the customer about the new day.
