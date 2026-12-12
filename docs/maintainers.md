# Maintainer manual

This manual covers the calculation engine, game data, and application assets. Most game updates
belong in JSON; change the engine only when the existing rules cannot express the behavior.

## Contents

- [Development and checks](#development-and-checks)
- [Calculation API](#calculation-api)
- [Editing game data](#editing-game-data)
- [Special mechanics](#special-mechanics)
- [In-game menu and manual inputs](#in-game-menu-and-manual-inputs)
- [Pet abilities](#pet-abilities)
- [Hatching Settings menu](#hatching-settings-menu)
- [Images](#images)
- [Localization](#localization)
- [Game evidence and limitations](#game-evidence-and-limitations)

## Development and checks

The application uses SvelteKit, TypeScript, npm, and Paraglide. Application imports use `#lib`.
The [checks workflow](../.github/workflows/checks.yml) installs from the lockfile on Node 24,
builds and tests the production preview in Chromium, then runs unit and maintenance tests,
type checking and lint. It does not publish the build or deploy the inventory proxy.

| Command                           | Purpose                                                     |
| --------------------------------- | ----------------------------------------------------------- |
| `npm install`                     | Install dependencies after checkout or a dependency change. |
| `npm run dev`                     | Start the development server.                               |
| `npm run check`                   | Check Svelte and TypeScript.                                |
| `npx vitest run --project server` | Run calculation, settings, and utility tests.               |
| `npm run test:scripts`            | Run maintenance-script tests.                               |
| `npm run build`                   | Build and prerender the static application.                 |
| `npx playwright test`             | Build, start a preview server, and run browser tests.       |
| `npm run lint`                    | Check repository formatting and lint rules.                 |

Use the smallest relevant test set while editing. For example:

```sh
npx vitest run --project server src/lib/calc/tests
npx vitest run --project server src/lib/settings/tests
```

Engine tests are in [calc/tests](../src/lib/calc/tests); other modules have their own `tests`
directories. Maintenance-script tests live in [scripts/tests](../scripts/tests); browser tests
live alongside routes. Add a regression test when changing a
calculation rule, including both a matching and a nonmatching target where applicable.

Hatching-specific presentation helpers currently live directly under `src/lib`, with settings in
`src/lib/settings` and home-page components in `src/lib/components`. A future organization
could group these under `src/lib/hatching`; keep components used by multiple features shared.
This is a proposed organization, not the current layout.

Before completing a data change, run the engine tests: they validate the bundled data as well as
calculation behavior. For image or UI changes, also run the build and relevant browser tests.
Format edited files with Prettier rather than reformatting unrelated files.

Tailwind scans `src` for utility classes. If application templates are added outside `src`, add
their location as an `@source` in [layout.css](../src/routes/layout.css).

## Calculation API

[calc/index.ts](../src/lib/calc/index.ts) exports the public API.
`getEngine()` loads and validates the bundled data once, then reuses that engine.
For custom data, use `loadGameData()`, `assertValidGameData(data)`, and `createEngine(data)`;
`createEngine` does not validate its argument.

```ts
import { getEngine } from '#lib/calc/index.js';

const engine = getEngine();
const selection = {
	sources: {
		'lucky-potion': { level: 'infinity' },
		'high-roller': { count: 20 },
		'pets-mastery': { level: 'level-23' }
	},
	date: new Date('2026-10-28T12:00:00Z'),
	eggsPerHatch: 6
};

const result = engine.calculateEgg('starlight-egg', selection, { variants: { xl: true } });
```

### Inputs

The second argument describes the player and calculation context:

| `Selection` field | Meaning                                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `sources`         | Source id → `true`, `false`, or `{ level?, count?, options? }`. Unselected sources are inactive unless declared `automatic`. |
| `slots`           | Slot id → egg ids placed there, such as a Permanent Shrine egg.                                                              |
| `date`            | Date used for schedules and weekday conditions. Defaults to the current time; all day boundaries are UTC.                    |
| `eggsPerHatch`    | Eggs opened in one batch. Defaults to 1; affects throughput and periodic bonuses.                                            |
| `infinityWorld`   | World whose pools feed an Infinity Egg. Required for Infinity Egg calculations.                                              |
| `manualStats`     | Stat id → final numeric stat value. See [manual inputs](#in-game-menu-and-manual-inputs).                                    |
| `injections`      | Injection id → pet ids to add to the egg (Infinity Egg included), replacing that injection's schedule (`[]` adds none).      |

The optional third argument selects the egg configuration and scenario:

- `state`: an egg state id, such as `4x-luck`.
- `variants`: opt-in display toggles. XL stays disabled unless explicitly enabled.
- `trueLuck`: True Luck type id → amount; `1` is neutral, `4` means ×4. Multiple types can be
  supplied together. This is separate from selecting an authored 4x egg state.

Use declared ids and valid levels. A leveled source without a recognized level is inactive.
Counted sources require a positive count and are capped at their configured maximum.
Level order comes from the source's `levels` array, not its names.

### Results and units

Chances are fractions: `0.01` means 1%, not one-in-100 stored as `100`.
Stats follow their definitions: luck and speed are multipliers; Shiny and Mythic chance stats
are fractions after their configured scale is applied.

Each entry in `result.pets` includes:

- `baseChance`: the original pool value before True Luck and pool rules.
- `chance`: the pet's final chance per egg, including all its variants.
- `variantChances`: the conditional chance of each variant, given that pet.
- `combos`: absolute per-egg chances for variant combinations. For example,
  `combos['shiny-mythic']` includes Shiny Mythic pets with other variants too; combinations
  are inclusive, not mutually exclusive.
- `injectedBy` and `variantOverrides`, when a schedule or fixed variant rule applies.
- `trueLuck`: the combined True Luck factor applied to that pet.

`result.variants` reports enabled toggles and matching availability rules.
`result.stats` contains egg-level stats; pet-targeted effects are evaluated separately for each
pet, so this is not a complete explanation of every pet's final chance.
`result.states` describes the weighted periodic-bonus states used in the average.

For diagnostics, `evaluateStat(statId, selection, { egg?, state?, pet? })` returns a stat and its
source contributions. Supply a pet when inspecting pet-targeted effects.
`activeSources(selection)` reports sources remaining after selection and overrides.

`eggsPerSecond(selection, eggId?)` is long-run throughput. For per-egg chance `p`, throughput `r`,
and `b` eggs per batch, a cycle takes `T = b / r` seconds and succeeds with probability
`q = 1 - (1 - p)^b`. The single-player settings screen accepts 1–12 eggs per batch, as in
`StatsUtil.GetMaxEggHatches`.

- `meanSecondsToHatch(p, r, b)` returns `T / q`: the expected time to the first successful
  completed batch, **not** `1 / (p * r)` (long-run seconds per drop).
- `secondsForConfidence(p, r, confidence, b)` returns the first whole cycle reaching the requested
  confidence. Median is 50%; Range is 50%–90%. Both time helpers default to a batch of one if omitted.
- `chanceWithinSeconds(p, r, b, seconds)` counts `floor(seconds / T)` completed cycles and returns
  the probability of at least one success. Session chance in the UI takes positive whole minutes
  (initially 60); an incomplete first batch has 0% success.

All three start before the first batch completes, assume uninterrupted hatching and fixed
independent per-egg odds, and ignore animation/network delays beyond the modeled cycle.
Where the engine averages periodic mechanics these estimates use the averaged chance, not the
player's unknown position in that cycle. Near-certain session estimates are not labelled as guarantees.

## Editing game data

All calculation data lives in [assets/data](../src/lib/assets/data).
[types.ts](../src/lib/calc/types.ts) defines the schema;
[validate.ts](../src/lib/calc/validate.ts) checks references and supported rule shapes.
Use stable ids, canonical in-game names, and finite numeric values. Renaming an id requires
updating its selectors, schedules, source relationships, images, and tests.

### Syncing from bgsi.io

Run `npm run data:sync` in a terminal to review each JSON file separately before writing. Egg
candidates are presented one at a time: first add/skip new eggs,
then update/keep changed existing eggs, and finally review eggs absent from the API for removal.
Unchanged eggs are not prompted. During additions, `n` skips remaining additions and moves to
updates; `q` stops the
entire egg review. Unreviewed eggs keep their local state. Within each phase, candidates are
reviewed newest release date first; API eggs matching a stored state's `gameName` update that state
under its parent egg. Egg updates requiring pets that were not accepted are skipped with a warning;
accept those pet additions and run the sync again to review the updates.

The script uses only the established BGSI endpoints: `/api/v1/value-list`, `/api/v1/eggs`,
`/api/v1/bounties`, and `/api/v1/assets/{asset_id}`. Egg `release_date` values are stored as
`releaseDate`; egg pools convert API percentages to fractions. New eggs are disabled and their
inclusion is always reviewed. Unknown worlds, unsupported pet data,
ambiguous API pet names, and id conflicts are skipped or reported. Super Enchant entries are ignored.
The locally defined Infinity Egg is preserved because the API does not provide it. Item eggs cannot
be identified without another data source, so this API-only sync does not classify them.

For Secret Bounty, the script imports observations and forecasts for today and later (UTC) when
their pets and eggs exist in the accepted catalog. Past dated entries are removed. A returned date
replaces the existing assignment for that date; other future, current and recurring entries and
existing bounty pet definitions are preserved. Missing pets or eggs are reported and skipped.
Forecasts are predictions and may change on the next sync.

Pet and egg images are fetched through BGSI's existing asset endpoint and saved as local 128px
WebP files using each pet or egg's canonical id. Existing image files are never replaced. This
downloads local copies; neither the repository nor the API documents uploading or creating Roblox
assets. Images rejected with HTTP 400 are skipped with a warning. HTTP 502, 503, and 504 image
responses are retried twice; if the gateway error persists, that image is also skipped with a
warning. The remaining sync continues, and missing images can be retried later. Other API or image
errors happen before data files are written. Run
`npm run test:scripts` and the relevant engine tests. Sync planning is separated into
[sync-bgsi-plan.js](../scripts/sync-bgsi-plan.js); [sync-bgsi.js](../scripts/sync-bgsi.js)
handles review, downloads, and transactional writes.

### File responsibilities

| File                                    | Maintained information                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------------------------- |
| `pets.json`                             | Pet identity, rarity, and tags. Ability values are stored separately.                         |
| `eggs.json`                             | Egg identity, world, tags, pet pools, alternate states, and Infinity pool membership.         |
| `tags.json`, `worlds.json`              | Declared pet tags, egg tags, and world ids. Tags are explicit; names do not imply membership. |
| `stats.json`                            | Stat initial values, final scales, and ordered stacking stages.                               |
| `pool-rules.json`                       | Ordered rules that turn stats into pool weights.                                              |
| Source files                            | Selectable or automatic bonuses and their effects.                                            |
| `variants.json`                         | Variant eligibility, unlocks, chances, opt-in behavior, and fixed overrides.                  |
| `slots.json`                            | Slot capacities and eligible eggs.                                                            |
| `mechanics.json`                        | Base hatch duration, single-player batch cap, and periodic bonuses.                           |
| `injections.json`                       | Date- or weekday-specific additions to regular egg pools.                                     |
| `true-luck.json`                        | Targeting and stacking for each True Luck type.                                               |
| `super-enchants.json`                   | Enchant roll weights, incompatible families, and effect values.                               |
| `menu-display.json`                     | Rules for reproducing the in-game stats menu.                                                 |
| `pet-stats.json`, `pet-stat-rules.json` | Pet abilities and the stat rules the Team Calculator uses, separate from hatch chances.       |

`poolStatCaps` in `eggs.json` caps the named stat multipliers used by pool rules for that egg. Caps
affect pool weights, not the displayed stat totals.

Source files include potions, elixirs, enchants, events, event-board, gamepasses, index, rifts,
runes, fragments, environment-buffs, egg-buffs, shrine-buffs, blessings, season, daily-perks,
upgrades, masteries, and milestones. Adding an entry to one of these files needs no loader change.
Register a **new source file** in [data.ts](../src/lib/calc/data.ts); its registration key becomes
the source's `category`.

### Pets, eggs, and states

To add a pet, create a `{ id, name, rarity, tags }` record and a matching ability record in
`pet-stats.json`. Add the pet to relevant egg pools using `{ id, chance }`.
Missing artwork must not prevent a pet from being included.

An egg's `world` controls world-targeted bonuses; its `tags` control other eligibility.
Do not assign a world just to make a bonus apply. For Infinity pooling, set `infinityPool` on
the contributing eggs.

Do not retain eggs that have left the game in the calculator catalog. Remove their egg records,
artwork, and any sources that only affect those eggs. Persisted selections are sanitized against the
remaining egg and source catalogs.

Alternate configurations belong in the regular egg's `states`, not in separate selector entries.
Each state supplies its **complete** tags and pet pool, replacing the parent's values.
With `matchesEggId: false`, the effective id is `<egg-id>:<state-id>`: rules targeting only the
parent id no longer match. Use that compound id when placing the state in a slot.

Santa, Hollygala, and Starlight Eggs accept Star and Ultra Infinity Elixirs. Starlight and Hollygala
also receive 0.025% additive luck per player hatching them.
Inventory-only reward eggs are not in the hatch selector.

### Catalog and mechanic verification

- **Catalog check:** The December 11, 2026 catalog review matched pet definitions, pet stats,
  and existing API-backed egg pools to bgsi.io. The rolling bounty schedule was refreshed on
  December 12 UTC; its last forecast date is December 30. A forecast is not an observation.
- **Mechanic evidence:** The bundled `StatsUtil.luau` client snapshot is dated December 4, 2026.
  Checking the API catalog does not verify formulas on live servers. See
  [game evidence and limitations](#game-evidence-and-limitations) for reported and assumed rules.
- Update the relevant date when reviewing its source, not just when rebuilding. Keep exact source
  pool weights. Read current levels from the source catalog rather than a second list in this guide.

### Sources and effects

Every effect specifies an egg target. There is no implicit "all eggs" default.
This example shows a hypothetical potion affecting only Void pets in one egg:

```json
{
	"id": "example-void-potion",
	"name": "Example Void Potion",
	"levels": [{ "id": "i", "name": "I" }],
	"effects": [
		{
			"stat": "voidLuck",
			"stage": "add",
			"eggs": { "ids": ["santa-egg"] },
			"pets": { "tags": ["void"] },
			"value": { "byLevel": { "i": 0.25 } }
		}
	]
}
```

Source controls:

- `automatic: true` selects the source without user input; conditions still gate its effects.
  Use it for bonuses derived from other settings (Lucky Streak from Pets mastery) or always on
  (the free Daily Perks); such sources get no menu row.
- `levels` defines an ordered list of levels. A `byLevel` value is the selected level's complete
  value, **not** a reward added to every earlier level. Missing entries contribute nothing.
- `count: { max?, label }` enables a counted selection.
- `options: [{ id, name }]` enables independent on/off parts of one source (Index Normal and
  Shiny). An effect with `"option": "<id>"` applies only while that option is ticked.
- `index.json` has a separate source per world, each with its own option values and
  single-world effect targets. Source ids keep Normal/Shiny selections independent in saved
  settings; targets control both row visibility and calculation. Add or adjust a world's
  Index there, not in the engine. The obsolete global `index` selection is discarded when
  loading older cookies; other settings are retained.
- `overrides` disables the listed sources entirely while this source is selected.
- `scales: [{ source, factor }]` multiplies the other source's resolved effect values, not the
  final stat. Multiple scaling factors multiply.

An effect names a `stat`, one of that stat's `stage` ids, an `eggs` target, and a `value`.
It may also restrict `pets`, require a `minLevel` or `minCount` on its own source, or use `when`.

| Value form                                       | Resolution                                                                                |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `0.25`                                           | Constant contribution.                                                                    |
| `{ "byLevel": { "i": 0.25 } }`                   | Exact lookup using the selected level id.                                                 |
| `{ "perCount": 0.05 }`                           | Contribution per selected count.                                                          |
| `{ "lerp": { "from": [0, 1], "to": [100, 2] } }` | Linear interpolation from count 0/value 1 to count 100/value 2, clamped to the endpoints. |

### Targeting and conditions

Egg selectors accept `ids`, `tags`, `worlds`, and `slot`.
Pet selectors accept `ids`, `rarities`, `tags`, `excludeTags`, and `maxBaseChance`.

- Different fields must **all** match.
- Entries within a positive list are alternatives: `tags: ["void", "celestial"]` matches either.
- `excludeTags` rejects a pet with **any** listed tag.
- `maxBaseChance` compares against the unboosted pool chance, including before True Luck.
- Use `"all"` for unrestricted egg targets. A targeted effect cannot match without egg context.
- Omitting an effect's `pets` means no pet restriction; a pet selector requires pet context.

Conditions support `sourcesActive`, `sourcesInactive`, `minLevels`, `minCounts`, egg and pet
selectors, `eggContainsRarities`, `weekdays`, `dates`, and `anyOf`. `eggContainsRarities` requires
at least one of the listed rarities in the hatchable pool, including the selected egg state, Infinity world, and injections.
Without an egg context it does not restrict the condition.
All specified fields must pass; `anyOf` additionally requires at least one of its subconditions.
All `sourcesActive` entries must be active, and all `sourcesInactive` entries must be absent.
Dates use `YYYY-MM-DD`; weekdays use UTC numbering, Sunday = 0.

### Stacking and pool normalization

The stat starts at `initial`, executes stages in file order, then applies its final `scale`.

| Stage operation | Effect on current value `x`                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `add`           | `x + sum(contributions)`                                                                            |
| `multiply`      | `x * product(contributions)`; a ×1.5 contribution is `1.5`.                                         |
| `divide`        | `x / product(contributions)`                                                                        |
| `multiplyBySum` | `x * (stage.initial + sum(contributions))`; the sum must exceed `applyIfGreaterThan` when supplied. |
| `divideBySum`   | `x / (stage.initial + sum(contributions))`                                                          |

Sum stages default their initial sum to zero. Configure a nonzero denominator for `divideBySum`.
Do not choose a stage from a buff's display name: match the game's actual stacking order.
For example, Mythic bonuses and their divisor belong in separate multiply and divide stages.

Pool rules then apply stats to matching pet weights in order. `cap` limits a rule's multiplier;
`applyIfGreaterThan` skips it unless the multiplier exceeds that threshold.
`redistributeTo` subtracts the increase equally from matching, unaffected entries, never below
zero. The completed pool is normalized to sum to one. A boosted base weight is therefore not
necessarily the same as the final displayed chance.

To add a chance category such as Celestial, declare the pet tag, add a stat if needed, define
a pool rule targeting that tag, and add sources contributing to the stat.

## Special mechanics

### Variants

A variant defines `chanceStat`, `eligible`, and optional unlock conditions in `requires`.
`baseByRarity`, when present, multiplies the chance stat by a rarity-specific base.
Missing rarity entries give zero. Conditional variant chances are clamped to `[0, 1]`.

`optIn` requires the caller to enable the variant explicitly. `availability` is informational:
it reports matching rules but does **not** gate calculation. This lets users inspect XL on eggs
that are not currently active. The global XL event reports availability on every egg, including
eggs outside the daily rotation list.

Fixed `overrides` apply to matching eligible pets; the first matching override wins.
`ignoresRequires` bypasses unlock conditions, not eligibility. Fixed chances ignore stat boosts.
The `no-mythic` tag excludes pets lacking Mythic art; `ignored-mythics` selects the reported
fixed-chance exception described under [limitations](#game-evidence-and-limitations).

### Scheduled pets

In `injections.json`, define each pet's base chance and schedule entries targeting eggs by date
or weekday. A matching pet is added only if not already in the pool.
`exemptFrom` lists pool-rule ids to skip, at either injection or pet level.
These schedules apply to regular eggs, not the aggregated Infinity pool.

Sync Secret Bounty entries from <https://bgsi.io/bounties> using the maintainer script above.
There is no application-side website fetch. Outside the recorded schedule, no bounty is added.
The settings menu shows a **Bounty Pets** dropdown on every egg, listing every pet in
the Secret Bounty pet list. It defaults to the bounty scheduled for that egg today (or None);
the user's choice for an egg replaces the schedule for that egg. The Infinity Egg is never
scheduled, so it defaults to None; a chosen bounty is added to its pool at the pet's own chance
and receives the same rarity luck as its secret row.

### Infinity Egg and True Luck

The Infinity Egg aggregates base pools from eggs whose `infinityPool` matches the selected world.
It rolls from its configured rarity table, applying only its named `rarityRules`, then distributes
each rarity among its pets in proportion to their original weights. Do not treat it as a regular
egg with the full pool-rule list.

True Luck modifies matching base weights before pool rules. Each type declares `pets`,
`stacking`, and `appliesToInjected`. The combined factor is:

```text
product(amounts of multiply types) * (1 + sum(amount - 1 for add types))
```

Eligibility based on `baseChance` remains unchanged. Non-neutral True Luck on Infinity Eggs is
unsupported and throws.

### Periodic bonuses and Super Enchants

Periodic rules specify a trigger interval, conditions, and either a stat multiplier or a guaranteed
variant. Batch stat bonuses require `affects: "oneEgg"` or `"allEggs"`. Calculations average
normalized pools across the repeating cycle; they do not predict the player's next trigger.
Guaranteed-variant rules use `p + (1 - p) / every` for eligible pets.

`superEnchantChances(data.superEnchants, { shiny })` calculates enchant odds independently
of a pet roll. `firstSlot` is the weighted first-slot chance; `anySlot` includes the second slot
on Shiny Super pets. The second slot excludes the first enchant's entire `family`.
These odds are conditional on having a Super pet, not per-egg probabilities.

For an enchant affecting a calculation stat, also add a source with the same id to `enchants.json`.
Its effect metadata alone does not apply the bonus; the source or periodic rule does.

## In-game menu and manual inputs

The game menu and hatch calculation are different outputs. Use `calculateMenuDisplay` for the
menu; do not derive it from `calculateEgg().stats`.
Its rules live in `menu-display.json`:

- The menu receives no actual egg, so egg-specific buffs are normally absent and index bonuses
  use the player's world.
- When a selected egg is supplied, rarity conditions use its hatchable pool (including its state,
  Infinity world, and injections) without applying egg-specific menu buffs.
- `fallbackWorld` supplies The Overworld for event eggs without a world. Callers with a known
  player world can pass `{ world }` explicitly.
- `excludeStages` removes arguments the menu does not receive: rift/board luck uses `postAdd`.
- `eggByWorld` provides an egg context only for menu lines that explicitly define one.
  Infinity Luck uses Hollygala Egg in The Overworld, but excludes the Christmas Infinity upgrade,
  which applies to hatch rolls rather than the debug menu.
- `format` defines percent, multiplier, or one-in display and rounding.
- Infinity Elixir doubles displayed Secret Luck. Its matching `debugCorrection` divide stage
  cancels that effect for hatch calculations and corrects manual readings; the menu excludes it.

`calculateMenuDisplay(engine, selection, { egg?, state?, world? })` returns numeric displayed values
and formatted text. It ignores manual overrides so the prediction still comes from selected buffs.

**Convert menu inputs before setting `manualStats`.** The engine accepts final stat units,
not the numbers printed in every menu line:

| Menu input            | Stored stat |
| --------------------- | ----------- |
| Luck `+250%`          | `3.5`       |
| Secret Luck `2x`      | `2`         |
| Shiny Chance `1 / 40` | `0.025`     |
| Hatch Speed `150%`    | `1.5`       |

Use `menuInputToStat(line, numericInput)` for this conversion. The UI must validate numeric
inputs before calling it, including a positive denominator for one-in values.
Manual values replace normal stat evaluation; only the stages hidden by the menu are added
on top. Egg-specific bonuses inside replaced stages cannot be reconstructed from a menu value.

Manual XL Chance is the Secret-rarity `1 / N` chance. Its default denominator comes from
`variants.json`'s `xl.baseByRarity.secret`. The UI converts it to the engine's XL multiplier
as `(1 / N) / baseByRarity.secret`, preserving the data-defined ratios for all other rarities.

### Current Stats summary

The box above Pet Chances has an independent **Total / Debug** display toggle. Total uses
the selected egg's fully stacked `result.stats`; Debug uses the rounded menu readings.
Celestial Luck and XL Chance, which have no menu lines, are evaluated with the same world-only
debug context. In Manual mode, Debug shows the entered stat readings and Total includes the
retained hidden stages. Switching this display does not change the inputs or pet table.

Luck is displayed as percentage above the base multiplier; Hatch Speed is the full percentage
of base speed. Eggs/second is `hatchSpeed * eggsPerHatch / 4.5`, so one egg with no speed bonus
is exactly `1 / 4.5` eggs/second. Chance values are always shown as reciprocals; Shiny Mythic
is the product of the clamped Shiny and Mythic stat probabilities. These are egg-level stat
chances, not individual pet odds or averages of periodic guarantees and pet-specific overrides.

XL displays the Secret rarity chance (`xlChance * baseByRarity.secret`); its information
popover shows the other rarities. Inapplicable luck rules and unavailable variants are dimmed
without hiding their values. Infinity uses only its configured rarity rules for applicability.
The desktop grid has two rows and five columns, reading down each column before moving right,
with fewer columns on narrow screens. Each compact stat has its icon on the left and its name
and value stacked on the right. Shiny Mythic uses its dedicated icon. The summary composes
existing shadcn components without modifying their source.

## Pet abilities

`pet-stats.json` contains one `{ id, tier?, stats }` record per catalog pet, with base `Bubbles` and
available currency abilities such as `Coins` and `Gems`. Keep game currency keys unchanged.
`tier` is the Legendary egg tier the game derives in `Eggs.luau` from the pet's hatch chance and
`Constants.LegendaryTiers` (2 at ≤ 0.02%, 3 at ≤ 0.0000909%); it is omitted when 1. These values
do not participate in chance calculations.

[team/pet-stats.ts](../src/lib/team/pet-stats.ts) loads both the ability records and
`pet-stat-rules.json`: additive Shiny/Mythic/max-level scaling, multiplicative XL scaling, enchant
percentages, the Super Bubble and Faster Bubbling enchant ids, `maxSupersEquipped`, `enchantSlots` (1 plus 1 for
Shinies, from `EnchantUtil.GetMaxEnchantSlots`), the Special enchants the calculator assigns
(`specialEnchants`; they need a Secret or a Legendary of at least `specialLegendaryTier`, and
`secretOnlyEnchants` need a Secret), `noStatEnchant` (Magnetism, used where Looter does nothing)
and `enchantMaxLevels` (from
`EnchantBuilder.new(n)` in `Enchants.luau`; enchants not listed have one level and show no
numeral). Super Enchant effect values are stored in
`super-enchants.json`; do not duplicate them here.

When updating the catalog, keep ability records aligned with pet ids. The team tests check
one record per pet, finite values, and valid Super Enchant references.

## Team Calculator

[/team-calculator](../src/routes/team-calculator/+page.svelte) loads inventories from bgsi.io and
picks the best team for Bubbles or a supported currency. Edit `TEAM_STATS`
in [team/evaluation.ts](../src/lib/team/evaluation.ts) to change the list (the first entry is the default);
old event currencies are left out on purpose.

The [team module](../src/lib/team/team.ts) exports evaluation, optimization, and inventory
parsing from separate files:

- `petStat` follows `PetUtil.GetStats`: base × factor × variant multiplier. Every pet is assumed
  max level (Power Orbs make XP irrelevant), so the level bonus is always the full `maxLevel`
  add. The factor is
  `teamMultiplier` for Team Up/Determination pets (1 otherwise), plus Looter (currencies except
  Gems) or Bubbler and the team's Super bubble boost (Bubbles). Bubbles are rounded. Other
  enchants such as Magnetism (pickup radius) add nothing.
- `teamContext`: `1 + Σ` Team Up/Determination bonuses (each stack counted once), `Σ` Super
  bubble boosts of equipped Supers, and `Σ` Faster Bubbling speed (`bubbleSpeedSuperEnchants`,
  `SuperUtil.GetBubbleSpeedBoost`).
- `evaluateTeam` totals currencies as `1 + Σ(value − 1)` like `StatsUtil.GetCurrencyMultiplier`.
  Bubble `values` and `total` are per blow, excluding the flavor base. `bubblesPerSecond` is
  `total × (1 + bubbleSpeed) / bubbleBlowInterval` (null for currencies).
  `pet-stat-rules.json` stores the game's 0.5-second base interval from
  `Constants.BubbleBlowInterval`; Faster Bubbling changes throughput, not bubbles per blow.
  The optimizer still maximizes bubble throughput rather than the per-blow total.
- `bestEnchants` / `withBestEnchants`: normal enchants are easy to reroll, so the optimizer ignores
  the inventory's normal enchants and gives every non-Super copy the best it can get under
  `EnchantUtil` rules: Team Up V (Determination for Secrets) plus Looter V/Bubbler V in a Shiny's
  second slot, or Magnetism for Gems when the pet can have it. Super Enchants can't be added
  later, so Supers keep the ones they have. Only the first Team Up style enchant counts, so a pet
  never benefits from both. Stacks are split into copies because enchanting unstacks a pet, and
  each copy adds its own Team Up bonus.
- `optimizeTeam` is exact under that assumption. For Bubbles, Supers are grouped by their real
  bubble boost and speed (other stats need no grouping), and every count per group (up to
  `maxSupersEquipped`) is tried with the strongest of each; the speed scales that choice's whole
  team. With every non-Super on Team Up, the shared multiplier only depends on how many Secrets
  and other pets are equipped, so it enumerates Secret and other counts and takes the best pets
  for each by a sorted merge. A Looter pet next to any Team Up pet always gains by switching, so
  the only other candidate is a team with no Team Up (non-Shiny non-Secrets on Looter). The tests
  compare it with brute force. Candidates are grouped and sorted as inventory stacks before
  expanding only enough strongest copies to fill the team in each equivalent enchant group.
  This preserves weaker pets that can supply Team Up or Super effects without allocating copies
  for millions of irrelevant pets. Grouping appends in linear time, and the no-Team-Up candidate
  list is prepared once per calculation, not once per Super combination. Normal enchants already
  use only their maximum levels; no approximate results or cache are needed.
- `parseInventory` maps bgsi.io pet names to catalog ids (unknown names are skipped and counted)
  and reads the saved team sizes.

The equip count defaults to the largest saved team across loaded accounts (15 if none).
Accounts, stat and equip count normally persist in `localStorage`. When storage is unavailable,
the calculator warns that preferences cannot be restored or saved and still works in memory.
Pet locks and ignores also persist per currency. A locked copy stays on that currency's team and
is excluded from the other currencies; reset ignored pets restores only the selected currency's
ignored copies. Locks are limited by the equip count and Super equip limit.
Pet names, secondary badges for Super/Shiny/Mythic/XL variants, and outline enchant badges use the
existing shadcn Item components; rarity is omitted. Inventory pet counts are not shown.
Variant and enchant badges wrap in separate rows; pets without variants have no variant row.
Enchant text uses the normal and Super colors in `enchantColors` in `pet-stat-rules.json`.
The game applies this color to the enchant title text.
`enchantColor` returns `undefined` for unknown external ids, leaving their text color inherited.
These game-authored text colors intentionally override semantic colors, even where contrast is low.

### Comparing team totals with the game

Team totals are retained but disabled by `SHOW_TEAM_TOTALS` in the page; set it to `true` to
restore it. Per-pet values and the Bubble speed badge remain visible.
Match the recommended normal enchants
(not the inventory's current ones) and max-level assumption before testing. Actual Super
enchants, including Bubble Machine and Faster Bubbling, are included.

The checked client formulas are `StatsUtil.GetBubblePower`, `GetBubbleBlowInterval`, and
`GetCurrencyMultiplier`:

- **Bubbles:** the game adds the equipped flavor's base bubbles before multiplying by Bubble Day,
  active shrine Bubbles blessings, milestone Bubbles buffs, Bubbles runes, the global Bubbling
  event (×2), the personal Bubbles Event (×1.25), the Infinity buff (×2), and guild Bubbles perks.
  It rounds the final power up. These additions and multipliers are excluded from the calculator.
- **Currencies on this page:** Coins and Tickets can have their own active potion/buff multiplier.
  VIP adds 0.15 to the Coins bonus factor; Double Gems adds 1 to the Gems factor.
  All six displayed currencies have `CanBeMultiplied`, so Treasure Day, milestone Currency buffs, shrine Currency blessings,
  and Infinity also apply. Double Currency adds 2 to the bonus factor for non-Gems currencies;
  Infinity adds 1. Do not treat these as independent multiplicative ×2 bonuses.
  The shrine Currency value is added to the pet/potion subtotal, not multiplied into it.
  The game rounds the final currency multiplier up; this calculator leaves the pet subtotal
  unrounded. None of these non-pet bonuses or final rounding is included.
- **Throughput:** bubbles/second assumes uninterrupted blowing. Storage/gum capacity, selling,
  network delays, and pauses can reduce observed output. Flavor and external bubble multipliers
  are also excluded from the per-second estimate.

Other event currencies have additional branches (for example Carnival upgrades and
currency-specific passes), but they are not currently selectable. The supplied game code is a
client decompile; server-side reward changes and live configuration are not verified here.

### bgsi.io proxy

bgsi.io sends no CORS headers, so the browser cannot call it directly.
[team/bgsi-api.ts](../src/lib/team/bgsi-api.ts) uses `VITE_BGSI_API_BASE` (default `/bgsi-api`)
in place of `https://bgsi.io/api/v1`:

- `npm run dev` / `npm run preview`: `vite.config.ts` proxies `/bgsi-api` to bgsi.io.
- Production (static FTP host): deploy [proxy/bgsi-cors-worker.js](../proxy/bgsi-cors-worker.js)
  as a Cloudflare Worker (`npx wrangler deploy proxy/bgsi-cors-worker.js --name bgsi-proxy`), then
  build with `VITE_BGSI_API_BASE=https://bgsi-proxy.<account>.workers.dev`. It only forwards GET
  `/players` and `/players/{id}`. Any proxy with the same paths works.

## Hatching Settings menu

The menu is built from the source files; new entries appear without code changes.
Each section of [+page.svelte](../src/routes/+page.svelte) lists the source files (categories)
it shows. A new source file needs a line there as well as its `data.ts` registration.

- `levels` → dropdown, last level first; selecting the active level clears it to the "None"
  placeholder, except for rifts, where the `1x` option clears the selection.
- `count` → number input; `count.max` is the upper limit.
- `options` → one row with a checkbox per option, side by side (Index: Normal, Shiny).
- None of these → checkbox. In the Events and Potions sections, these share one dropdown per file.
- `automatic` sources have no row.
- A `count` source that `overrides` a leveled source in the same file → that dropdown's "Other"
  option with a number input (the custom rift). "Other" is always last. Its effect has
  `"minCount": 2`, so a custom multiplier of 1 is the same as `1x` (no rift).

- **Order levels from lowest to highest** in the data. The menu reverses them so the best
  option is first; `"optionOrder": "ascending"` keeps them lowest first (the rift).
  `noneLabel` names the selectable no-effect option for the rift (`1x`).
- **Applicability comes from effect targets.** A row is hidden for an egg when none of its
  effects' `eggs` (or `when.eggs`) can match it; `slot` targets use `slots.json` eligibility.
  Sources without effects are always shown, unless they only `scales` another source, which
  then decides. To hide a setting for an egg, fix the egg's tags or the effect's target.
- **Sections with no applicable rows are hidden.**
- **Enchants** pair a Super Enchant with its "+" version through the shared `family` in
  `super-enchants.json`; list the base enchant before its "+" version in `enchants.json`.
- **Egg Selection** shows `rifts`, `index`, and `egg-buffs`. The World row appears for eggs with
  `infinity` data.
- Row icons come from `source-icons.json` and do not change with the selection. Dropdown
  options show an icon only when the source has level-specific art (`levels` in
  `source-icons.json`), e.g. potions; a single shared icon is not repeated per option.
  Multiselect rows use the `ui-icons.json` entry named after the source file, if any.
- Labels are the data `name`s; section and category titles are in `messages/en.json`.

The Pet Chances table recalculates through `calculateEgg` using `toSelection` whenever the
selected egg, world, settings, or UTC date changes. Each pet has one row with columns for the
Normal (the overall `pet.chance`, including all variants), Shiny (`pet.combos.shiny`), Mythic
(`pet.combos.mythic`), and Shiny Mythic (`pet.combos['shiny-mythic']`). All are absolute
per-egg inclusive chances (including additional variants such as XL), not conditional
`variantChances`; do not multiply them independently. Zero or unavailable chances display `-`.
The UI sorts a derived copy of `result.pets` by rarity (Common, Unique, Rare, Epic,
Legendary, Secret), then Secret-only tag tier (regular, Celestial, Infinity, Void),
then descending overall `pet.chance` within each group (rarest at the bottom).
Multiple secret tags use the highest tier; nonsecret tags do not affect ordering.
Equal tier and chance retain the engine's existing order. Engine ordering is unchanged.
`formatChance` in Auto mode displays probabilities strictly above `0.001` (0.1%) as localized
percentages. Positive probabilities at or below that boundary use a localized `1 / N`,
where `N` is `Math.round(1 / chance)`. The Percent and Fraction settings override Auto.
Each pet's decorative, lazy-loaded 40px normal image precedes its name, using the shared
`PetImage` component for consistent rendering and deployment-aware image paths.
Manual mode converts the entered menu values into `manualStats` while retaining settings
for stages hidden by the game menu. Manual inputs accept only positive whole numbers, sanitized
as you type like the enchant inputs: decimals are truncated and zero or negative values clear the
field. An empty field represents zero (no chance for a one-in field); calculated mode does not use
manual values.

Fresh settings default Pets Mastery to level 6, unlocking Shiny (level 2) and Mythic
(level 6) through the engine's existing gates; rarity and pet exclusions still apply.
Saved settings are retained exactly, including None (an absent mastery entry) and other
mastery levels. Missing cookies use fresh defaults; saved empty sources stay empty.

## Images

Image configuration is separate from calculation data. Choose assets through
[images/assets.ts](../src/lib/images/assets.ts) and the image mappings, not paths in raw markup.

### Bundled eggs, items, and icons

Build inputs are WebP files in [assets/images](../src/lib/assets/images):

| Path relative to that directory                                    | Convention                                                                                |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `eggs/<egg-id>.webp`                                               | Canonical egg id; alternate egg states reuse the regular egg image.                       |
| `items/potions`, `items/elixirs`, `items/fragments`, `items/runes` | Item type, then canonical item/tier name.                                                 |
| `icons`                                                            | Shared game icons. Subdirectories group `ui`, `worlds`, `milestones`, and `placeholders`. |

[source-icons.json](../src/lib/images/source-icons.json) maps source ids to extensionless asset
ids. Use a string for a shared icon, or a default plus level overrides:

```json
{
	"luck-rune": {
		"default": "items/runes/luck-i",
		"levels": {
			"i": "items/runes/luck-i",
			"ii": "items/runes/luck-ii",
			"iii": "items/runes/luck-iii"
		}
	}
}
```

The default is representative art when a level has no separate image.
[ui-icons.json](../src/lib/images/ui-icons.json) maps interface purposes such as `logo`
and `egg-selection`, independently of source ids.

Use `sourceImage(id, level?)`, `eggImage(id)`, or `uiImage(id)` with `enhanced:img`.
They return enhanced image objects, not URL strings. An unmapped source or egg returns
`undefined`; the caller decides whether to omit the image or show a placeholder.
A broken configured asset id throws instead of silently hiding a bad mapping.

The asset registry imports local WebPs through the existing enhanced-img Vite plugin and
generates 64px/128px responsive sources. For new PNG artwork, use the existing conversion
settings: 128 × 128, transparent `contain`, WebP quality 80, alpha quality 90.
The converted WebP is the build input; the pipeline does not require the PNG.
Reuse shared files rather than copying an identical icon under each entity.

Run `npm run images:optimize` after adding PNG artwork. The
[conversion script](../scripts/optimize-images.js) recursively processes PNGs in
`static/images` and `src/lib/assets/images` with the settings above, preserving filenames
and aspect ratios. It validates each saved WebP before removing its source PNG and refuses
to overwrite existing WebPs. Existing WebPs and other formats are left unchanged.
Run `npm run test:scripts` to test the converter and sync script.

### Pet images

Pet artwork stays in `static/images/pets/<pet-id>/<variant>.webp`, grouping
each pet's artwork together. For example, King Doggy's normal image is
`static/images/pets/king-doggy/normal.webp`. The variant is `normal`, `shiny`, `mythic`,
or `shiny-mythic`. XL and Super reuse the applicable artwork.
Use [PetImage](../src/lib/components/PetImage.svelte) on all pages instead of rendering pet
artwork directly. Pass `petId` and optionally `variant` (`normal` by default), `super`, and `xl`.
The shared 40px square frame retains the former team avatar's rounded-md corners, subtle
theme-aware border, and muted fallback styling, with a muted background behind the artwork.
The former avatar rendered at 40px because its `data-size="lg"` rule overrode `size-12`.
The frame contains the artwork; `xl` zooms only the artwork to 2x and clips it
to the frame, while `super` overlays a smaller Super Star at the bottom right without zooming
the star. Both options can be combined. The team calculator derives these options from each
pet's variant tags; the hatching table uses normal artwork.

The component uses [petImageUrl](../src/lib/images/pet-images.ts) for the already optimized
static WebPs, not thousands of enhanced imports. Use `petImageVariant` from the same module
to select the artwork from variant tags.

The path helper does not check file existence. Missing artwork is allowed, so callers must not
assume every pet has every variant image. Do not remove pet data to satisfy image coverage.

Use the bgsi.io sync above to download missing pet artwork. For artwork not available there,
use the ids in `Pets.luau`'s `Image` calls and an authorized Roblox session to download from
`https://assetdelivery.roblox.com/v1/asset/?id=<asset-id>`, then run the image optimizer.
Unauthenticated asset requests return HTTP 401. The source's OG Guardian Skull Shiny Mythic
asset id (`11138464243842981544627471039`) is malformed and needs a corrected source id.

Check new image mappings and artwork when updating game data.
Favicons remain PNGs in `static` and use SvelteKit's `asset()` for deployment-aware URLs.

## Localization

Canonical pet, egg, and buff names remain in data. Translate interface vocabulary through
[messages/en.json](../messages/en.json) and Paraglide.

[i18n/labels.ts](../src/lib/i18n/labels.ts) maps calculator vocabulary to
`<stat|variant|rarity|category>_<snake_case_id>`, for example `secretLuck` → `stat_secret_luck`.
Pass the data name as the fallback when using `label`; without a supplied fallback, it uses the id.

Add messages when introducing stats, variants, rarities, or source categories.
Locale configuration is in [project.inlang/settings.json](../project.inlang/settings.json).
Do not edit generated files under `src/lib/paraglide`; development and production builds
compile them from the message files.

The Inlang plugins are npm development dependencies loaded from `node_modules`, so translation
compilation does not wait on CDN requests. Keep their local paths in
[project.inlang/settings.json](../project.inlang/settings.json).
Dev, tests, and builds use the same `locale-modules` output layout. Do not let them switch layouts
in the shared output directory: a build could otherwise delete `messages/en.js` while a running
dev server still imports it. Restart the dev server once after changing this configuration.

## Game evidence and limitations

The supplied decompiled game code is **client-accessible evidence**, not a server specification.
Keep confirmed client behavior, reported in-game behavior, and assumptions distinct when changing
rules. Preserve a short note for a meaningful exception; do not annotate ordinary fields with
provenance or repeat what the configuration already says.

### Behaviors that must not be silently corrected

- **XL divisor bug:** the special event adds 0.25 to the divisor, reducing XL chance despite its
  ×1.25 card. The World Eggs milestone also adds to that divisor. Both intentionally follow the
  supplied implementation.
- **Secret Pets milestone:** the game defines Shiny/Mythic rewards, but the client chance
  getters do not read them. Only the implemented Luck and Secret Chance rewards apply.
- **Menu differences:** omitted egg buffs and world fallback are deliberate. Menu output is not
  evidence that the underlying hatch chance is the same.
- **Bubble Shrine speed:** the client adds baseline-one values (1.05-1.25) at shrine levels
  20-50. The data follows that literal addition, not an inferred 0.05-0.25 bonus.

### Manual state and external schedules

- Global-event checks read server-written `workspace` timestamps. Special and purchased events
  also depend on runtime state unavailable to this application. Event selection remains manual.
- Daily XL and Secret Bounty selection use seeded Roblox engine RNG. The application does not
  reproduce it or claim to know the current daily XL eggs. Rotation tags identify candidates only.
- Bounty dates and egg assignments come from bgsi.io. Pet identities and base chances agree with
  the supplied constants, but the client's egg list differs from the website. Treat the website's
  egg assignments as external evidence, not client-confirmed behavior.
- The retained Black Sparkletime Tuesday injection is legacy external schedule data; its weekday
  and chance are not claimed as newly client-verified.

### Assumed or reported rules

| Mechanic                  | Current model and evidence boundary                                                                                                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Burst Blessing            | Boosts one egg in a triggering batch. `SuperUtil.GetBurstBoost` has no client callers establishing server application.                                                                                    |
| Celestial Board event     | Uses the event card's ×1.25 as a +0.25 Celestial Luck contribution. Client stat code never reads this event; server effect is unconfirmed.                                                                |
| Super Palooza             | Uses ×2 from the event card; client stat code does not establish its application.                                                                                                                         |
| IgnoredMythics            | Fixed 1% Mythic chance, ignoring boosts and the unlock requirement, is reported in-game. The client uses the list only for a tooltip; server-side use is possible.                                        |
| Infinity Elixir           | The debug menu doubles Secret Luck, but client `GetSecretLuck` omits this multiplier; hatch calculations follow the getter.                                                                               |
| Default True Luck targets | Non-Void legendaries and secrets; server-side application remains unconfirmed.                                                                                                                            |
| Event-egg menu world      | Falls back to The Overworld unless a world is supplied explicitly.                                                                                                                                        |
| Menu luck rounding        | Floors the numeric percentage. The game's `FormatSuffix` implementation was not supplied, so exact suffix formatting and rounding are unconfirmed.                                                        |
| Super Duplication         | Stores values 2.5/10 for reference. Application is server-side and the unit is unconfirmed; no duplication calculation is implemented.                                                                    |
| Luckier Together          | Friendship: +5% (Buffs mastery level 4) or +10% (level 8) Luck per friend in the server, added after rifts (`friendAdd` stage). The menu has no Buffs mastery setting and always assumes +10% per friend. |
| Lucky Streak              | Automatic once Pets mastery reaches level 4 (Lucky II, +20%) or level 11 (Lucky III, +30%) when the egg can hatch a legendary; assumed active since the streak itself is not tracked.                     |

When stronger evidence changes one of these rules, update the data, the relevant regression test,
and this limitation together.
