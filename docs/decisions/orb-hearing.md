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

## 3. Not decided on hearing

- **Names.** Phones and models get names wrong ("Sipho" was heard as "Sipo", "Sepo" and "Cpol"). A hint list helps, on the phone (a later version of the plugin, Android 13 and up) or on Cloudflare, but it sends customers' names along with the request. Pierre's decision.
- **Another model for the orb itself.** To be chosen on about 20 real sentences in his own voice, with names, amounts, Afrikaans words and site noise, not on sellers' own tests.
- **Speaking back and going on by itself.** The Office shows its answer; it does not say it aloud, and the next question needs a tap. Asked of Pierre 2026-12-24.
