# Level format, version 1

A TankForge level is one JSON document. The campaign levels in `src/levels/campaign`, the library in the browser and the links you share all use it. The game checks every document it reads with `validateLevel` (`src/core/level/validate.ts`); nothing else is trusted.

## Example

```json
{
  "format": "tankforge-level",
  "version": 1,
  "name": "Crossroads",
  "terrain": [
    "..........................WW........",
    "..........................WW........",
    "......FFFFFF..............WW........",
    "......FFFFFF..............WW........",
    ".................BB.................",
    ".................BB.................",
    ".................BB.................",
    ".................BB.................",
    ".................SS.................",
    ".................SS.................",
    ".................SS.................",
    ".................SS.................",
    ".................BB.................",
    ".................BB.................",
    ".................BB.................",
    ".................BB.................",
    "....................................",
    "....................................",
    "....................................",
    "...................................."
  ],
  "base": {
    "x": 2,
    "y": 9
  },
  "playerSpawns": [
    {
      "x": 6,
      "y": 6
    },
    {
      "x": 6,
      "y": 12
    }
  ],
  "enemySpawns": [
    {
      "x": 33,
      "y": 1
    },
    {
      "x": 33,
      "y": 17
    }
  ],
  "roster": [
    "raider",
    "raider",
    "hunter",
    "raider",
    "sniper",
    "hunter"
  ],
  "maxAlive": 3,
  "spawnIntervalSteps": 150
}
```

## Fields

| Field | Type | Rules |
| --- | --- | --- |
| `format` | string | Always `"tankforge-level"`. |
| `version` | integer | Always `1`. A future version adds a migration, and version 1 documents must keep opening. |
| `name` | string | 1 to 40 characters, no spaces at either end, no control or bidirectional-override characters. |
| `terrain` | 20 strings | Each string has 36 characters, one per cell, read from the top-left. `.` empty, `B` brick, `S` steel, `W` water, `F` forest. |
| `base` | cell | The player's base. |
| `playerSpawns` | 2 cells | Where player 1 and player 2 start. |
| `enemySpawns` | 1 to 6 cells | Where enemies appear. They take turns. |
| `roster` | list | The enemies of the level, in the order they appear: `"raider"`, `"hunter"`, `"sniper"`, `"runner"`, `"rival"` or `"butcher"`. At least 1 and at most 40. |
| `maxAlive` | integer | 1 to 8 enemies on the field at once. |
| `spawnIntervalSteps` | integer | 30 to 600 simulation steps between enemies (60 steps are one second). The editor offers slow 240, normal 150 and fast 75. |

No other field is allowed.

A **cell** is `{ "x": 0, "y": 0 }`. The field has 36 columns (`x` 0 to 35) and 20 rows (`y` 0 to 19). A base or a spawn covers a 2×2 area, and the cell is its top-left corner, so `x` goes up to 34 and `y` up to 18.

## What the validator checks

| Code | Severity | Meaning |
| --- | --- | --- |
| `schema` | error | A wrong type, a missing or unknown field, or a value out of range. |
| `overlap` | error | The base and the spawns overlap each other. |
| `blockedSpawn` | error | The base is not on empty ground, or a spawn is on something other than empty ground or forest. |
| `outOfField` | error | A 2×2 area leaves the field. |
| `emptyRoster` | error | There are no enemies. |
| `unreachableBase` | error | An enemy spawn has no route to the base, even counting bricks as passable. |
| `isolatedPlayer` | warning | A player spawn has no route to any enemy spawn. |
| `exposedBase` | warning | An enemy spawn has a clear line of fire to the base. |

A level with errors cannot be played or shared. Warnings are shown but do not block anything.

## In a link

The Share button of the editor turns a level into `<page address>#map=1.<payload>`. The payload is the minified JSON, compressed with raw DEFLATE (the browser's `CompressionStream`) and written in base64url without padding. The game rejects a link of more than 8,192 characters, stops inflating after 65,536 bytes, and validates the result like any other level. Opening a link never saves anything.
