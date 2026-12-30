> **Status:** real. **Verified:** 2026-12-29. **Owns:** worker/src/map-suggest.ts, worker/src/engine/map-pin.ts, worker/src/engine/job-place.ts, worker/src/engine/place-speech.ts, app/lib/core/ui/where.dart, app/lib/data/where_choice.dart.

# An address is a place on the map

Pierre, 2026-12-29, 20:24: "in jobs there is a box for where when assigning a fitter. The where refers to the actual site or customers address, can we link that to a map, the same with wherever we have addresses".

## What it does

- **An address is a button.** On a job's page, in the list of jobs, and on a customer's or supplier's page, a tap opens the phone's own map there.
- **A job with no address of its own is at its customer's.** The page says so. When the job gets its own address, that one counts, and the customer's spot is never put on it.
- **"Where" takes a location somebody sent.** A Google Maps link, the location WhatsApp shares, or the two numbers, pasted into the box, becomes the exact spot; the words that stood beside it stay. "I'm there now" uses the phone's own position, asked for once and never in the background. "See it on the map" checks it before it is sent. The same box is on the page after a yes, on Make a job, on Change customer or supplier, and behind "Change where it is" on a job.
- **The exact spot goes before the words** whenever there is one: maps often stop close by for a farm or a new estate.

## What is kept

- `mapPin` ("latitude,longitude", at least four decimals, about ten metres) on a job and on a customer's or supplier's details. A location too rough to find a door by is refused.
- `job.place` says where a job is after it was made. It could not be changed before. It is held and approved like any change (event `job.placed`, the latest stands).
- **A new address takes the old spot off**, for a job and for a customer, unless a spot comes with it. The old spot is not at the new address.
- Whoever may plan jobs or change customers may have a pasted location read (`/engine/business/place`); it was the owner's alone.

## By voice

- "Take me to Mrs Naidoo", "where is Ward's job?", "take me to my next job", or "where is this?" on a job's page: the sentence, and one tap to the map (`place.find`). The map never opens by itself. Work at several places is told as several, never guessed.
- "Ward's lounge is at 12 Palm Road, Ballito" makes a card (`job.place`). Every word of the address must have been said by the person, or it asks.

## Not done, not proven

- No real phone has opened the map from here. The real model read the sentences in run 52615675998 (`stock-line.md`).
- Service cases keep an address in words, without an exact spot.
- No route over several jobs in a day, no travel time, no map inside The Office. No distance is worked out.

## Streets while you type
Pierre, 2026-12-30, 10:13: "Can we make the map search the street while you type?". Everywhere an address is typed, whole addresses appear under it when the finger rests; a tap takes one, "Keep mine" closes the list.

- The search is Photon (photon.komoot.io), over OpenStreetMap: free, no key, "please be fair", and no promise that it is up. When it is down or slow nothing appears and typing works as before. Another search can take its place in one function (`ask`, `map-suggest.ts`).
- Only the typed words leave the server, and roughly (ten kilometres) where the business is, so that its own streets come first. Never whose address it is.
- OpenStreetMap knows few house numbers in South Africa. The typed number is kept in front of the street, and the exact spot is set only when that very number was found.
- South Africa only, in one constant, until businesses have a country (`claude/COUNTRY_SETTINGS.md`).

Not proven: how many South African streets it finds. On the day it was built the service could not be reached from the workspace, so it was tested with made-up answers. `tools/place-look.py` (staging mode `converse-model-run`, models `places`) asks it for ten real streets. If that is poor, the better one is Google's address search: it needs a Google Cloud key with a bank card behind it; 10,000 requests a month are free, then about $2.83 for each 1,000 (Google's price list, read 2026-12-30).

The first check (run 52728870624, 2026-12-30) asked nothing: its script forgot to put the fresh test business on the engine. Put right; not run again yet.

Staged: `live-apk`, run 52729133822, commit `f692b6d`, 2026-12-30, passed.

## One address box everywhere
Pierre, 2026-12-30, 13:34, with the card "Where the job is": "On this card it doesnt come up with search, look for every instance where adresses get used and make it uniform".

- **Why no streets, as far as can be told from here.** The card already used the shared box. Two faults in the search were found: it asked for the best eight streets in the whole world and then threw away those outside South Africa, so a common name could leave nothing; and a search that failed said nothing at all. Now only the country is searched, and the box says "Looking for streets…", "No street found for that" or "The street search does not answer just now". Whether the service answers at all from Cloudflare is still not proven; the box will now say so.
- **One box, `WhereField` (`app/lib/core/ui/where.dart`):** a new job, where a job is, the page after a yes, a new customer or supplier (which had no address at all), changing one, a new or corrected service case, the business's own address, and an address corrected on an approval card. Rule R6 in `tools/app-structure.test.js` fails when an address is typed in a plain box.
- **Service cases keep an exact spot** (`mapPin`), are at their customer's when they have no address of their own, and their address opens the map in the list.
- **On an approval card** the spot travels with the address: another address takes the old spot off, unless one comes with it. Before this a corrected address kept the old one's spot.
- **Only words** are kept for an address read off a photographed business card: streets are offered there, a spot is not.
- Not changed: the old app (`main.dart`), and a new customer said inside a spoken quote, which has no address field.

Staged: `live-apk`, run 52749291970, commit `e61eb98`, 2026-12-30, passed.

Seen on his phone, 14:40 ("Well done"): "14 High" gives streets on the card "Where the job is", so the free search answers from Cloudflare. The first two were in Cape Town and Boksburg. One was wrong: "Boksburg High School, 14 Albu Road" carried the 14 he typed. A typed number now only goes in front of a street that was itself found. Staged: `live-apk`, run 52784004762, commit `06a1b6e`, 2026-12-30, passed. Not yet tried on a phone.
