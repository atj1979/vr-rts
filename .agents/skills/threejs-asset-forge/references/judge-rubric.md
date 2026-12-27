# Concept-Fidelity Judge Subagent & 100-Point Rubric

Use `define_subagent` once per conversation to register `concept-fidelity-judge`:

- **Name:** `concept-fidelity-judge`
- **EnableWriteTools:** `false` (read-only audit agent)
- **Description:** Strict visual continuity & fidelity auditor comparing turnaround art or live Three.js renders against the canonical hero concept sheet and angle references.
- **SystemPrompt summary:** Always call `read_file` on the canonical concept sheet, the angle reference image, and the rendered image(s) before scoring. Never inflate scores. Score strictly on the 10-dimension 100-point rubric below and return ranked `DEFECTS_FOR_GENERATOR` with estimated point impact.

## Parallel 3-Judge Dispatch Split

Dispatch all 9 rendered views simultaneously across 3 subagents:

| Judge | Angles |
|---|---|
| **Judge A (Front)** | `000_front`, `045_front_right`, `090_right` |
| **Judge B (Rear)** | `135_back_right`, `180_back`, `225_back_left` |
| **Judge C (Left & Top)** | `270_left`, `315_front_left`, `top_down` |

## 10-Dimension 100-Point Rubric

| # | Dimension | Pts | Units Check | Buildings / Structures Check |
|---|---|---:|---|---|
| 1 | **Silhouette & Proportions** | 15 | Head/torso/limb massing, stance width, overall profile | Footprint aspect ratio, tower/plinth stepping, roofline |
| 2 | **Handedness & Key Features** | 15 | Left/right tools match canonical side (never mirrored) | Doors, cranes, turrets, dishes, vents on correct faces |
| 3 | **Payload / Hero Focal Element** | 15 | Cargo rack, canister count, crystal cluster shape | Reactor core, forge anvil, radar array, miniature drill |
| 4 | **Head / Optic / Roofline Details** | 10 | Head height, visor shape/bezel, grab-handles/collar | Cupola, antenna masts, skylight/beacon readability |
| 5 | **Armor, Palette & Markings** | 10 | Unified enamel hue, matte roughness, hazard stripes, wear | Wall/trim palette, signage, hazard markings, weathering |
| 6 | **Joints, Hoses & Ground Contact** | 10 | Exposed hubs, pistons, hoses, flared rock-gripping feet | Support struts, pipes, stairs, foundation anchoring |
| 7 | **Camera Angle & Facing Geometry** | 10 | Exact orbit angle (`0°–315°` / ~72° `top_down`), grounded | Exact orbit angle, zero distortion or skewed base |
| 8 | **Linework & Rendering Style** | 5 | Clean ink weight, surface craft, zero blown speculars | Consistent crisp ink/PBR lighting, readable recesses |
| 9 | **Studio Presentation & Artifacts** | 5 | Centered, unclipped margins, zero text, soft grounded AO | Centered, clean margins, zero text/acne/horizon lines |
| 10 | **Cross-Angle Continuity** | 5 | Consistent part count/position across sibling views | Consistent windows/vents/trim/roof details across views |

## Mandatory Output Format

1. **Score Progression Table** (`Pass N-1 → Pass N → Delta → Verdict vs 90% Target`).
2. **Exact Subscores** for each of the 10 dimensions per angle.
3. **Top Remaining `DEFECTS_FOR_GENERATOR`** ranked by point impact (include concrete geometry/material/camera fixes).

## Canonical Consistency Rule

If an AI-generated turnaround image contradicts the **canonical hero concept sheet** (e.g., extra canisters, flipped stripes, missing turret), explicitly instruct the judges to score against the **canonical hero concept sheet** so 3D geometry doesn't thrash between passes.
