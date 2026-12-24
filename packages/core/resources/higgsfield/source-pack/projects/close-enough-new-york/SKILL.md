---
name: Close Enough (New York) Project Source Notes
description: Evidence-bounded notes from the fetched Higgsfield Close Enough project brief for the user-supplied New York project ID.
source_id: hf-project-ca1151d8-6cb0-4c39-ae7d-2419c1a96aa1
source_url: https://higgsfield.ai/generate?projectId=ca1151d8-6cb0-4c39-ae7d-2419c1a96aa1&brief=1&from=%2F%40higgsfield.studio%2Fprojects%2Fnew-york
evidence_status: PAGE_CONTENT_FETCHED_DATE_ANOMALY
retrieved_on: 2026-12-02
scope: project-brief-only
tags: [higgsfield, source-notes, close-enough, new-york, ai-film]
---

# Scope and provenance

The supplied Higgsfield project ID returned a readable brief titled **Close Enough** (the upload calls it **New York / Close Enough**). The page reports “Updated 12/17/2026 at 09:38 PM,” later than the 2026-12-02 retrieval date; treat page dates and time-sensitive claims as unresolved. The brief's text and embedded selected frames were returned, but no private project export, playable final video, prompt folder, or complete asset manifest was inspected.

The uploaded `higgsfield_studio_master_skill.txt` section 5 names New York / Close Enough and lists the same project ID. This confirms provenance inside the upload, not the accuracy of the production claims.

# Page-reported project facts

- A noir short film set in New York City in 1975, described as 3:32 long and assembled from ten 30-second generated clips. The page says 185 video takes and prompt versions up to 90, with about 24 hours of work; it attributes these counts to a project folder and launch log that were not separately inspected.
- Page-described process: a director/story table → written style rules → still-image variants and human selection → labelled scene prompts → iterative generation and review → hand edit → voice and music work against the locked cut.
- The brief says it created 523 stills across people, places, and props, and that places were generated in ten variants before the director selected references. These are page-reported counts, not an exported asset inventory.
- The page describes clips as multi-shot 30-second scenes with acting, dialogue, camera movement, and native sound. Its own wording frames these as findings from this production, not a general specification of Muse Video 2.0.
- Source-listed clip groups are K01–K10. The page gives short descriptions for all ten, but combines K05/K06 and K09/K10 in its list; this pack preserves those pairings instead of inventing missing distinctions.

# Evidence-bounded reusable procedure

Keep story and visual rules in versioned records, create and approve references before generation, make one deliberate change per prompt revision, compare actual takes against a shot/story checklist, and keep final cut and approval decisions human-led. Re-check current tool support, permissions, licensing, consent, and costs before running anything. This is an original summary of the page's production notes, not a tested local workflow.

# Segment files

The source-bounded segment notes live in `segments/`:

- K01 Studio
- K02 The shot
- K03 Darkroom
- K04 Night ride
- K05–K06 Six nights (the source groups these together)
- K07 The phone
- K08 Apartment
- K09–K10 The floor / ending (the source groups these together)

The brief supplies only selected illustrative-frame captions with times (for example 0:04, 0:29, 0:56, 1:35, 2:12, and 2:26), not exact in/out timecodes for every clip. Those captions are not used to infer segment boundaries.

# Asset boundary

The brief embeds selected illustrative stills with names such as `jones.jpg`, `lisa.jpg`, `contact.jpg`, and `loc_01_studio_v09.jpg`; it also reports aggregate still-image counts. These are not a complete project asset list. The images were not downloaded or individually inspected, and no per-asset skill files are created from these illustrations or counts.
