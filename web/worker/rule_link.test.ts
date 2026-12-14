import { test } from "node:test";
import assert from "node:assert/strict";
import { atQuote } from "./rule_link.ts";

test("a short quote is the whole fragment, dashes and commas encoded", () => {
  assert.equal(atQuote("https://x.eu/a", "Part 2: Control and indicating"), "https://x.eu/a#:~:text=Part%202%3A%20Control%20and%20indicating");
  assert.equal(atQuote("https://x.eu/a", "anti-freeze, here"), "https://x.eu/a#:~:text=anti%2Dfreeze%2C%20here");
});

test("a long quote goes by its first and last four words", () => {
  assert.equal(atQuote("https://x.eu/a", "one two three four five six seven eight nine"),
    "https://x.eu/a#:~:text=one%20two%20three%20four,six%20seven%20eight%20nine");
});

test("no quote or no url leaves the link as it was", () => {
  assert.equal(atQuote("https://x.eu/a", ""), "https://x.eu/a");
  assert.equal(atQuote("", "quote"), "");
  assert.equal(atQuote("https://x.eu/a#top", "word"), "https://x.eu/a#top:~:text=word");
});

test("brackets stay as the Python engine writes them", () => {
  assert.equal(atQuote("https://x.eu/a", "anti-freeze, (here)"), "https://x.eu/a#:~:text=anti%2Dfreeze%2C%20(here)");
});
