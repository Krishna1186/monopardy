# Question bank

Monopardy has 933 questions: 17 board topics with 15 per difficulty
(765 tile questions), plus 7 chance categories (168 questions). All are
India-first, with some well-known Hollywood and world trivia.

## How repeats are avoided

1. **Within a game** a question is never asked twice until every question for
   that topic and difficulty has been used (`internal.usedQuestions`).
2. **Across games** every device remembers each question it was shown
   (localStorage key `monopardy.seen.v1`, up to 1,500 ids with the hour they
   were seen). When a player joins a room, their device shares its 600 most
   recent sightings with the room (`{ t: 'history' }` message, about 20 KB).
   The host then draws, in order of preference:
   - a question **nobody at the table has seen**,
   - otherwise one from the **quarter of the pool seen longest ago**.
   Every client keeps the merged history, so it still works after a host
   handover. The history never goes into `GameState`, so broadcasts stay small.
3. **New packs come first.** Questions nobody has seen win automatically, so
   each new pack is served before older material.

Question ids are `topic-slug` + a hash of the prompt, so reordering files or
adding packs never changes an existing id. Editing a prompt's wording gives it
a new id, which just means it counts as unseen again.

## Adding a fresh pack

1. Create `src/data/packs/YYYY-MM-<name>.ts` exporting a `QuestionPack`
   (copy an existing pack for the shape). Rows are
   `[prompt, correct answer, wrong, wrong, wrong]`; the correct answer is
   always written first and the engine shuffles options.
2. Use the exact tile names from `src/engine/config.ts` under `topics`. Under
   `chance`, an existing category name adds to it and a new name creates a new
   chance category.
3. Append the pack to `PACKS` in `src/data/packs/index.ts`.
4. Run `npm test`. `src/data/questions.test.ts` rejects duplicate prompts
   (across the whole bank), repeated or empty options, prompts that contain
   their own answer, over-long text, unknown topics, and lopsided tiers.

Aim to add questions evenly across tiers (the test allows at most 3 apart per
topic) and keep difficulty uniform:

- **easy**: most Indian adults would know it from school, news or everyday life
- **medium**: someone who follows the topic casually would know it
- **hard**: needs real interest or specialist knowledge

Avoid facts that go stale (current CEOs, "latest" records, office holders) and
anything contested. When a fact has a well-known nuance, rephrase so only one
option is defensible.
