# Asset review

Rigged units (`courier`, `dart`, `rampart`, `prism`, `bastion`, `warden`) are reviewed in VR, exported as JSON, and fed into the next modelling pass. Combat units receive 5 passes (`v1`–`v5`), and `courier` was extended through 9 passes (`v1`–`v9`).

## Gallery

The main menu has **Asset gallery**. The same room opens directly at `?gallery` (the site base is `/vr-rts/`, so the deployed URL is `https://atj1979.github.io/vr-rts/?gallery`). On desktop, click the top-left **Main menu** button or press `Esc` at any time to return to the main menu.

Every unit and building stands on a pedestal at authored scale, where 1 cell = 1 meter. Unit iterations (`courier` `v1`–`v9`, `dart`/`rampart`/`prism`/`bastion`/`warden` `v1`–`v5`) stand in labeled rows beside the unit switcher, and the version named in `src/assets/approved.ts` is marked `match`.

An inspect copy sits in front of the pedestals:

| Input | Result |
| --- | --- |
| Grip, or a fist | Grab the inspect copy. Moving the hand slides and yaws it. |
| Second grip or fist | Two-hand scale, same idea as the mesa. |
| Pinch on the copy | Hand-tracking grab. |
| Trigger or pinch on a button | Poke. |
| Desktop drag on the copy | Rotate it. Wheel scales it. Click pokes the same buttons. |

Poke buttons, per version when the asset has iterations:

- Version (`v1` … `vN`)
- Clip: `idle`, `walk`, `run`, `gather`, `build`, `work`, `death`, `attack`
- Team: Lumen amber / Umbra violet
- LOD 0 / LOD 1
- Stats: triangles, draw calls, bones, influences, textures, bounding radius, footprint
- **Approve** or **Reject**
- Preset tags: too blocky, unclear role, needs glow, weak silhouette, muddy animation, over budget, reads clearly, original
- A letter picker for a short note (48 characters)
- **Export**

Reviews are stored in `localStorage` under `glassreach.assetReviews`.

## Export file

`glassreach-reviews.json`:

```json
{
  "format": "glassreach.assetReviews.v1",
  "reviews": [
    {
      "assetId": "courier",
      "version": "v2",
      "verdict": "approve",
      "tags": ["needs glow"],
      "note": "BASKET READS",
      "at": "2026-11-28T18:00:00.000Z"
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `format` | Always `glassreach.assetReviews.v1`. |
| `assetId` | Manifest id, without `@version`. |
| `version` | `v1` … `vN` (`v1`–`v9` for Courier, `v1`–`v5` for Dart and Rampart). |
| `verdict` | `approve` or `reject`. |
| `tags` | Zero or more preset tags. |
| `note` | Letter-picker text. May be empty. |
| `at` | ISO-8601 timestamp. |

On desktop, **Export** downloads that file and copies it to the clipboard. In VR the same JSON is copied when the browser allows it, and the panel shows an 8-character code (FNV-1a of the file) so you can confirm the copy.

## The loop

1. Validate all asset geometry budgets and footprint bounds in under a second (no browser):
   `npm run check:assets`
2. Render a single iteration, or batch multiple iterations in one reused browser session with fast draft passes (`--fast` / `--full-last`):
   - Single version: `npm run render:asset -- <id> [--version vN]`
   - Zero-interaction batch across versions/assets (fast drafts + full final + `art/iterations/batch-report.md`):
     `npm run iterate:assets -- --targets foundry,armory,waystation --versions v1,v2,v3`
     or `npm run iterate:assets -- --all-structures --fast`
   Output lands in `art/iterations/<id>/vN/` (stills on full passes, `contact.png`, `turntable.webm` on final passes, `stats.json`). `critique.md` in that folder is written after looking at the renders.
3. The owner opens the gallery, compares `v1`…`vN` at real scale and on the inspect copy, and exports reviews.
4. The next pass reads that JSON, plus the critique, and builds the next version. Stop once every brief score is at least 4 and the budgets pass (5 passes each for Dart/Rampart/Prism/Bastion/Warden; 9 total passes for Courier; 8 passes for workshop buildings Foundry/Armory/Waystation/Spire; 3 passes for mesa features/nodes).
5. `src/assets/approved.ts` is the one line that chooses which version the match loads. Older versions stay registered as `<id>@vN`.

The render studio is `studio.html`. It loads a procedural builder or, if one is not registered, the manifest glTF, then the procedural stand-in.
