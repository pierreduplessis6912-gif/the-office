> **Status:** unaudited. **Verified:** 2026-12-24 (against `app/lib/data/one_utterance.dart`, `app/lib/data/speech_input_device.dart`, `worker/src/ai.ts`; a scripted model, not a real voice). **Owns:** `app/lib/data/one_utterance.dart`, `app/lib/data/speech_input_device.dart`.

# How the orb hears

Pierre, 2026-12-24: "How is the orb taking spoken word internally now? And are there better technology that we can use for speed and quality?", and to the first step: "Yes add it".

## 1. Two ways the voice comes in

- **Talking to the orb:** the phone's own speech recognition turns the voice into words, and only the words are sent. No recording is kept, so a word heard wrongly cannot be looked into afterwards. Android does not allow a recording to be made at the same time.
- **A voice note:** the recording is kept first, then heard by a model on Cloudflare (`transcribe`, `worker/src/ai.ts`).

## 2. What changed in the hearing (2026-12-24)

- **The orb's own timing** (`app/lib/data/one_utterance.dart`). Over after 2 seconds without a new word (was 3), after 6 seconds when nothing is said, and at most 2 minutes (was 30 seconds). The plugin's two timers are no longer used: its own change list for 7.6.0 says each one kept shrinking while a person talked, which ended longer messages early. Android may still close the microphone itself at a pause; the app cannot stop that.
- **The last version of the words is waited for,** at most 0.7 seconds after the microphone closes. Before, the first "not listening" ended it, often with the version before the best one. An empty last version never wipes out words already heard.
- **South African English** is asked for when the phone is set to English and its recogniser has it. A phone in Afrikaans keeps Afrikaans. If the phone refuses the language, it listens again in its own. The country is fixed in one place (`DeviceSpeechInput(language:)`); the separate country settings project must feed it.
- **Two minutes of talking fits.** The Office refused more than 500 characters, about 30 seconds; it now takes 2,000. Anything over 500 goes to the conversation (`engine/ask.ts`), which can take more than one thing out of it.
- **Voice notes are heard by the newer Whisper** (`whisper-large-v3-turbo`, the same price band), and by the older one only when the newer cannot be reached. No language is forced, and no names from the business are sent.
- **The words appear as they are said** (Pierre, 19:31: "I want a similar feel to using claude when talking"), on Home and on the small orb, and the orb moves with the voice (`LiveSpeech`, `app/lib/core/ui/live_words.dart`). A phone set to less motion keeps the orb still.

## 3. Voice mode

Pierre, 2026-12-24, 19:31: "I want a similar feel to using claude when talking"; to the plan below, 19:40: "Lets add it". Built (`app/lib/core/voice_mode.dart`, `spoken_answer.dart`), one switch shared by the big orb and the small one:

- **Off unless switched on,** and off again when the app is started afresh, so it never reads out what a customer owes while they stand there. The switch is where the orb is being talked to, never on Home.
- **The Office's own sentence is said;** the figures stay on the screen. Money is said as "9200 rand 50", "#4" as "number 4". A long answer is cut at a sentence. What was typed is not said.
- **It listens again by itself** after speaking, with the answer still there. Silence ends that round and a tap goes on; "that's all" or "stop" ends the talk.
- **It never listens for a yes.** Where something must be approved or a message sent, it says so and waits for a tap.
- **A tap cuts it off** and listens. Cutting in by talking is not built: the phone would hear its own voice.
- **The phone's own voice** (`flutter_tts`): the best English voice installed on it, the one nearest home among equals (`best_voice.dart`, 2026-12-25). Never one that needs the phone maker's network, because answers hold names and amounts. The words are not sent to a voice service by The Office; whether the phone's own voice uses the network is the phone's setting.
- **The screen stays on** for three minutes after the last thing said (`wakelock_plus`), because a locked phone would end the talk. Another app in front, or a locked screen, silences it at once.

## 4. Names as they are heard

Pierre, 2026-12-24, 22:49, after trying it: voice mode "is awesome", but "Pierre's plumbing is a challenge on voice". His phone wrote "Pierce plumbing", and he saw "the engine answered 404". He had to ask for "invoices made out to a plumbing store", and was then told there was one invoice when there are five. Fixed (`worker/src/engine/names.ts`):

- **A name nobody has is held against the names the business does have,** by sound (Soundex, as the older app did) and by how many letters differ. Nothing leaves the business for this.
- **Looking up and opening may go on with it** when exactly one name fits every word, and the answer says so first: "I took "Pierce plumbing" as Pierre's Plumbing."
- **Nothing is recorded, noted or sent on a sound.** It asks "Did you mean Pierre's Plumbing?", and a yes makes the card, which still waits for approval.
- **A customer described in words** ("a plumbing store") gives everything of theirs of the kind asked for. A search by words now says it holds only what has every word, so the model no longer calls it the only one.
- **The app says the engine's reason** in words, never "the engine answered 404". The listening screen stands in the middle again, and a long answer is written smaller.

## 5. Without signal

Pierre, 2026-12-25, 21:46, in flight mode: "The orb keeps saying i did not catch that in flight mode, so orb is totally dead with no connection". The phone's hearing goes through the network, and the app hid that. Now (`app/lib/data/no_signal.dart`):

- **The phone is asked to hear by itself** when it cannot find The Office's address, or the recogniser reports a network fault. This works when an English language pack is on the phone. The words are then kept, with "Send it again".
- **Otherwise it says why:** "There is no signal, so I cannot hear you", with a box to type in. What is typed is kept in the same way.
- **Not built:** answering without signal, recording a voice note to send later, and keeping words after the app is closed.
- **Not proven:** hearing without signal on a real phone.

## 6. Not decided on hearing

- **Names, before they are heard wrong.** Section 4 mends most of it afterwards. A hint list would help earlier, on the phone (a later version of the plugin, Android 13 and up) or on Cloudflare, but it sends customers' names along with the request. Pierre's decision.
- **Another model for the orb itself.** To be chosen on about 20 real sentences in his own voice, with names, amounts, Afrikaans words and site noise, not on sellers' own tests.
- **A better voice than the phone's own** (Pierre, 2026-12-25: "that voice is terrible lol"). Found: Aura-2 by Deepgram on Cloudflare, about US$0.03 for each 1,000 letters. It would send the spoken answer, with names and amounts, to that model. **Decided** by Pierre, 2026-12-25, 22:57: "Lets stick to the android free voice for now". Not to be built unasked.
- **Cutting in by talking.**
