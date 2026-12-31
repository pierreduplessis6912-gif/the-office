// "What is the weather this week?", "Will it rain on Thursday?", "Can we work outside tomorrow?" (docs/decisions/weather.md), declared as data like every other entry (speech.ts). It only looks; moving a job for the rain is said like any other move and approved.
import { invokeRead } from "./operations";
import type { Speech } from "./speech";

export const WEATHER_SPEECH: readonly Speech[] = [
  { id: "weather.find", tryIt: { say: "What is the weather this week?", after: "customer" }, describes: "THE WEATHER: how warm, whether it rains, and which jobs outside it falls on (\"what is the weather this week?\", \"will it rain on Thursday?\", \"can we work outside tomorrow?\"). Never for moving a job.",
    mustSay: /\b(?:weather|rain\w*|dry|wet|sun(?:ny)?|storms?|thunder\w*|wind\w*|hot|cold|warm|forecast|outside|outdoors|degrees|temperature)\b/i,
    arguments: { day: "the day they asked about, only if they said one: today, tomorrow or a weekday" }, slots: { day: { kind: "day", optional: true } },
    direct: async (v, c) => invokeRead(c.env, c.member, "weather.find", typeof v.day === "string" ? { on: v.day } : {}) },
];
