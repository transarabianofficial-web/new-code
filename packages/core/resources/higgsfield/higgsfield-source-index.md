# Higgsfield source-pack index and provenance ledger

**Index snapshot date:** 2026-12-02 (session date).

**Purpose:** Keep user-supplied links, uploaded notes, fetched page text, playlist listings, and generated source notes traceable without conflating them.

**Important:** “Fetched” means the page-retrieval tool returned text for that URL. It does not mean the private studio workspace, source media, or generation logs were inspected.

## Evidence labels

- **PAGE TEXT FETCHED** — readable text was returned from a public page URL. Claims remain attributed to that page; page dates below contain a temporal inconsistency.
- **PLAYLIST LISTING FETCHED** — the fetched playlist exposed a title, video ID, and displayed position. This does not verify the video's contents.
- **USER-SUPPLIED NOTES — NOT INDEPENDENTLY VERIFIED** — text from `packages/core/resources/higgsfield/` supplied by the user. It is reference material, not independent verification of linked pages or media.
- **MEDIA NOT REVIEWED** — no complete video playback, downloadable target project export, full asset file, or generated take was inspected.

## Temporal anomaly and retrieval history

The **original index snapshot is 2026-12-02**. Multiple pages in that snapshot report updates on **2026-12-16, 2026-12-17, or 2026-12-18**, and the YouTube page reports a December 16/17, 2026 publication/upload. The master upload also contains update/creation dates of December 13, 17, and 18, 2026. These dates were future-dated relative to the original snapshot. Preserve them as page/upload claims from that snapshot; do not retroactively rewrite its retrieval date or treat those timestamps, view counts, or time-sensitive product claims as valid metadata for other sources.

### Targeted Dark Butterfly re-fetch — 2026-12-21

A later, narrowly scoped re-fetch checked only the two distinct Dark Butterfly-related project IDs with `brief=1`:

- Supplied target ID `b16eecbc-79a6-4e18-ae16-b6f27be11998` again returned an empty brief titled **B2 Goldfish**, not Dark Butterfly; the page reported an update on **2026-12-17**.
- Separate uploaded-note ID `d05cf9fa-cc82-44f5-8663-ae117d6677ba` returned the **Dark Butterfly** project brief in three chunks; the page reported an update on **2026-12-17**.

The page-reported December 17 update date was after the original snapshot and before this targeted re-fetch. This event updates only the retrieval history for these two IDs. **It is not a refresh of the index, the other Higgsfield pages, playlists, videos, or source-pack notes.** No private export, generated media, or complete asset manifest was inspected.

## 1. User-supplied targets and access results

| Source ID | Supplied target | Fetched result / source identity | Current status and remaining boundary |
|---|---|---|---|
| `hf-dark-butterfly-target` | [User-supplied Dark Butterfly URL](https://higgsfield.ai/generate?projectId=b16eecbc-79a6-4e18-ae16-b6f27be11998&brief=1&from=%2F%40higgsfield.studio%2Fprojects%2Fdark-butterfly), ID `b16eecbc-79a6-4e18-ae16-b6f27be11998` | The first fetch returned the generic sign-up shell; adding `brief=1` returned a read-only brief titled **B2 Goldfish** with “This brief is empty.” It reports an update on 2026-12-17. | **Target identity mismatch; date anomaly.** Metadata-only note: [`source-pack/projects/dark-butterfly-target/SKILL.md`](source-pack/projects/dark-butterfly-target/SKILL.md). Do not attribute the uploaded Dark Butterfly story to this ID. |
| `hf-zephyr-primal-target` | [ZEPHYR: PRIMAL full-film brief](https://higgsfield.ai/generate?projectId=4def465c-6493-46ed-b44b-f6d3a760fb9c&brief=1&from=%2Foriginal-series%2Fzephyr-primal%2Ffull-film), ID `4def465c-6493-46ed-b44b-f6d3a760fb9c` | A readable page titled **ZEPHYR: PRIMAL** was returned, including its fact sheet, story, tools, and four-step workflow. It reports an update on 2026-12-18. | **Page text fetched; date anomaly.** Project note: [`source-pack/projects/zephyr-primal/SKILL.md`](source-pack/projects/zephyr-primal/SKILL.md). No full project export, timeline, or asset manifest. |
| `hf-good-boy-target` | [GOOD BOY project brief](https://higgsfield.ai/generate?projectId=c0dba87c-0b31-4127-a364-4a7fd0b7dfbe&brief=1&from=%2F%40higgsfield.studio%2Fprojects%2Fgood-boy), ID `c0dba87c-0b31-4127-a364-4a7fd0b7dfbe` | A readable, multi-section project brief was returned. It reports an update on 2026-12-17. | **Page text fetched; date anomaly.** Project note: [`source-pack/projects/good-boy/SKILL.md`](source-pack/projects/good-boy/SKILL.md). The brief's ten-sequence overview is not a 15-scene timeline. Only the boss-back-room scene has enough published detail for its own segment note. |
| `hf-love-story-target` | [User-supplied Love Story URL](https://higgsfield.ai/generate?projectId=0e3acc80-d2af-444f-9fa3-6fa6a064b457&from=%2F%40higgsfield.studio%2Fprojects%2Flove-story), ID `0e3acc80-d2af-444f-9fa3-6fa6a064b457` | The page exposes a folder named **09 Car - Forest Road and Tokyo** under parent **Neon Cinema Trailer**, parent ID `b6e3c624-233b-4939-be06-21c9973532b8`. It reports 16 assets in that folder and 483 assets at parent level; the parent brief is empty. The page reports an update on 2026-12-16. | **Folder listing fetched; date anomaly.** Metadata-only note: [`source-pack/projects/neon-cinema-09-car-folder/SKILL.md`](source-pack/projects/neon-cinema-09-car-folder/SKILL.md). The master upload uses the parent ID but calls it Love Story; do not treat the 16-item child folder as the complete Love Story project. Thumbnails were not downloaded or visually reviewed. |
| `hf-new-york-target` | [New York project brief](https://higgsfield.ai/generate?projectId=ca1151d8-6cb0-4c39-ae7d-2419c1a96aa1&brief=1&from=%2F%40higgsfield.studio%2Fprojects%2Fnew-york), ID `ca1151d8-6cb0-4c39-ae7d-2419c1a96aa1` | A readable brief titled **Close Enough** was returned; the upload calls it New York / Close Enough. The page reports an update on 2026-12-17. | **Page text fetched; date anomaly.** Project note: [`source-pack/projects/close-enough-new-york/SKILL.md`](source-pack/projects/close-enough-new-york/SKILL.md). Eight evidence-bounded segment notes represent the ten source clip IDs; two pairs remain grouped because the brief does not split their content. No full video or media files were reviewed. |
| `yt-workshop-38f14vHSCFo` | [Ultimate AI Filmmaking Workshop](https://www.youtube.com/watch?v=38f14vHSCFo), video ID `38f14vHSCFo` | The page returned the title, channel attribution, a stated duration of 5:53:10, and transcript text. It reports published/uploaded dates of 2026-12-16/17, which are future-dated relative to retrieval. | **Metadata and transcript excerpt fetched; date anomaly.** Only transcript chunks 0–2 of 26 were reviewed; the video was not watched and the transcript was not reviewed end-to-end. Note: [`source-pack/videos/38f14vHSCFo/SKILL.md`](source-pack/videos/38f14vHSCFo/SKILL.md). No timestamp-bounded segment skills. |
| `yt-higgsfield-channel` | [Higgsfield AI channel — Featured](https://www.youtube.com/@HiggsfieldAI/featured) | The page returned a partial set of featured uploads and playlist shelves, including the AI Filmmaking Masterclass and Higgsfield Originals playlists. | **Featured-page excerpt fetched, not a full channel crawl.** No complete channel video or playlist inventory is claimed. |

### Important project-ID distinctions

1. **Dark Butterfly:** supplied target ID `b16eecbc-79a6-4e18-ae16-b6f27be11998` returns **B2 Goldfish** with an empty brief, while uploaded-note ID `d05cf9fa-cc82-44f5-8663-ae117d6677ba` returns a detailed **Dark Butterfly** brief. These are distinct project records; the page dates are future-dated.
2. **Love Story / Neon Cinema:** supplied ID `0e3acc80-d2af-444f-9fa3-6fa6a064b457` is displayed as the `09 Car - Forest Road and Tokyo` folder under parent `b6e3c624-233b-4939-be06-21c9973532b8`. The parent page title is `Neon Cinema Trailer` and its brief is empty; the upload labels the parent ID Love Story. Keep child folder, parent project, and upload narrative separate.
3. **Zephyr:** supplied target is **ZEPHYR: PRIMAL**, ID `4def465c-6493-46ed-b44b-f6d3a760fb9c`. The master upload's section 7.6 is **Zephyr Special**, ID `03f15fb6-c85c-427d-b030-c509b967d4ba`. No relationship is established.
4. **New York:** supplied ID `ca1151d8-6cb0-4c39-ae7d-2419c1a96aa1` returns the brief titled **Close Enough** and matches the ID in the upload's New York / Close Enough notes.

## 2. Fetched playlist listings

The user had not supplied a separate playlist URL. The master upload included playlist ID `PLaQe6ms8V2M6XXEbnKKG0Lw85CuXbls4L`; the URL was recovered from that file and fetched. The channel's featured page also linked the Higgsfield Originals playlist. Playlist listings verify displayed titles/IDs/positions only, not video content. Each fetched playlist said **“3 unavailable videos are hidden”**; those entries' IDs and titles were not exposed.

### AI Filmmaking Masterclass — `PLaQe6ms8V2M6XXEbnKKG0Lw85CuXbls4L`

[Fetched playlist page](https://www.youtube.com/playlist?list=PLaQe6ms8V2M6XXEbnKKG0Lw85CuXbls4L). The page returned 33 visible rows and three hidden/unavailable entries. The upload describes only five deep-dives; the fetched list is broader.

| Visible position | Video ID | Playlist title |
|---:|---|---|
| 1 | `_pCSCiFnKPg` | How To Make Insane AI Anime Using Kling 4.5 (ITOKIRI Breakdown) |
| 2 | `sc4sUCCUKFk` | I Tested Astra 6.3 + Blender For AI Videos (Insane Results) |
| 3 | `38f14vHSCFo` | Ultimate AI Filmmaking Workshop By Higgsfield AI |
| 4 | `9OCjtX42iVs` | Master Higgsfield AI in 30 Minutes (Full Tutorial) |
| 5 | `mu_8D93Dkik` | How To Make AI Animation That Doesn't Look Generic ("Below The Surface Scene" Breakdown) |
| 6 | `oqtXc0yI1S8` | How To Make A Fashion Commercial Using Claude Fable 5.2 + Higgsfield AI |
| 7 | `FRukXPBqlNo` | The Newest Workflow For Ultra Realistic AI Characters (Seedance 2.5 in 4K + Claude Fable 5.2) |
| 8 | `1BzzdY-nK9A` | How I Get Perfect AI Realism in Every Shot (3 Steps) |
| 9 | `sCukTWZEt7Q` | You Will Stop Burning Your AI Credits After Watching This (3 Tips) |
| 10 | `ktGkJfxNN9M` | I Spent 72 Hours Making a Commercial with AI (Full Workflow) |
| 11 | `wFbgrPmVXb0` | How I Make Realistic AI Short Films Using Seedance 2.5 - Full Guide |
| 12 | `cBxKZcalwkM` | How We Made a 60M View AI Drama (Step-by-Step) |
| 13 | `kFKpcCHkuPI` | The Cheapest Way To Make an AI Commercial (Full Tutorial) |
| 14 | `vUYq38wC_xI` | GPT Astra 6 + Blender + Higgsfield Builds The Craziest Cinematic Scenes! |
| 15 | `OiULPvTJ-0E` | How To Save AI Credits With Higgsfield + Blender (No One Talks About This Workflow) |
| 16 | `QfylrxtQSSs` | How to Make a Wedding Love Story Using AI (Full Tutorial) |
| 17 | `s-eeHOkkLss` | Hell Grind: Rebuilding Our Biggest Fight Scene from Scratch |
| 18 | `GNxmt_4IifA` | How I Built a Car Commercial With AI (Every Prompt I Used) |
| 19 | `CHHH8tNioSc` | I Made a Viral AI Short Film From Scratch — Full Workflow (Seedance 4K + Claude Fable 5) |
| 20 | `0HIRIT7px9Y` | This is How I Made an Ultra Realistic AI Short Film Using Seedance 2.0 in 4K (Full Workflow) |
| 21 | `HSON-SoFz7s` | 5-Step Workflow To Make Ultra-Realistic AI Short Films (Seedance 2.0 4K) |
| 22 | `Yte-UGhYkPQ` | I Added Insane AI VFX to Real Footage in 4K (Seedance 2.0) |
| 23 | `bY8RDKoBwU0` | Seedance 4K Just Made AI Filmmaking Look Ultra Realistic! |
| 24 | `DvRGamF7uRo` | I Mixed AI With Real Footage! (Premiere Pro + Higgsfield AI) |
| 25 | `6aJ2BneDB5M` | How to Make Ultra Realistic AI Videos (28 Best Tips) |
| 26 | `-scKERL7PK0` | How to Make AI Films That Don't Look AI (Full Tutorial) |
| 27 | `zYPgz6sOy74` | How To Make an AI Animated Short Film (Full Workflow) |
| 28 | `LUWMI0zy0BQ` | We Made a K-Pop Action Series Using Seedance 2.0 |
| 29 | `PsQovs2FwqQ` | Seedance 2.0 Complete Breakdown: Every Format Going Viral Right Now |
| 30 | `036jyFZWppw` | Seedance 2.0: Arena Zero Breakdown |
| 31 | `Y59LwQNmRJY` | Filmmakers Are About to Panic When They See This |
| 32 | `tW40b122Rbs` | The Complete AI Short Film Workflow Everyone's Missing |
| 33 | `IAswRvWjdD8` | AI Videos Look Bad? Here's Why |

Nine source-specific video notes exist for videos 38f14vHSCFo, 1BzzdY-nK9A, cBxKZcalwkM, HSON-SoFz7s, CHHH8tNioSc, ktGkJfxNN9M, mu_8D93Dkik, sCukTWZEt7Q, and FRukXPBqlNo. Except for the first video's transcript excerpt, their methods are **upload-derived only**; see the individual `source-pack/videos/<id>/SKILL.md` files.

### Higgsfield Originals — `PLaQe6ms8V2M7BR3p0FXxiR-HuHDsDzXav`

[Fetched playlist page](https://www.youtube.com/playlist?list=PLaQe6ms8V2M7BR3p0FXxiR-HuHDsDzXav). The page returned 18 visible rows and three hidden/unavailable entries.

| Visible position | Video ID | Playlist title |
|---:|---|---|
| 1 | `MSP-4RSH1dY` | ITOKIRI: The Most Gorgeous Anime Made With AI — Higgsfield Kling 4.5 |
| 2 | `UQDM-ZigvGo` | The World's Most Realistic AI Film — Higgsfield Originals (2026) |
| 3 | `IAl240xpSGM` | The Trigger — AI Action Short Film — Higgsfield Originals (2026) |
| 4 | `2z7Y6G84Iy4` | Red Flag — 90s Hong Kong AI Short Film — Higgsfield Originals (2026) |
| 5 | `Y_aqMIhURyk` | KÖK BÖRÜ — AI Animated Short Film — Higgsfield Originals (2026) |
| 6 | `NT681LXQYPI` | Adiliada — Sci-Fi AI Action Comedy — Higgsfield Originals (2026) |
| 7 | `HjXWZ-BdyS0` | Zephyr - Special Episode — Higgsfield Original Series (2026) |
| 8 | `h_qQ0aKyXEA` | The Cully Hill Boys — N3on, Israel Adesanya and MK — AI Action Film |
| 9 | `s-eeHOkkLss` | Hell Grind: Rebuilding Our Biggest Fight Scene from Scratch |
| 10 | `t33k2tn4GpA` | Hell Grind — World's First Ever AI Feature Film — Higgsfield Originals (2026) |
| 11 | `BwVG_n9-jz4` | KÖK BÖRÜ - Higgsfield Animation Short Film 2026 - Official Teaser Trailer |
| 12 | `CVzfQuC0aMU` | Hell Grind — Official Trailer — Higgsfield Original Series |
| 13 | `NAc2Uc0MbB8` | MORK — Viking Action Series — BTS — Higgsfield Original Series (2026) |
| 14 | `F6MgT_Bdgz8` | MORK — Viking Action Series — Episode 1 — Higgsfield Original Series (2026) |
| 15 | `digHr6k38x0` | Hell Grind - Episode 1 — Higgsfield Original Series (2026) |
| 16 | `wavkN2Uag44` | AI Created This Entire Music Video |
| 17 | `LQ-vSa9_H98` | Zephyr - Episode 1 — Higgsfield Original Series (2026) |
| 18 | `qqcH-1Rk-ow` | World's First Ever AI Action Series - Arena Zero Ep.1 |

The channel's featured page and these playlist snapshots are partial, time-sensitive views. No full channel crawl, complete playlist export, or item ordering beyond the visible listing was verified.

## 3. Uploaded-reference evidence

| File | What it contains | Provenance limits |
|---|---|---|
| `higgsfield_studio_master_skill.txt` | Ten named film-note sections; workshop/masterclass and companion-video summaries; studio/product notes; source URLs; many prompt examples and aggregate counts. | User-uploaded text. Its section 13 label “VERIFIED SOURCE URLS” is not proof that the URLs were independently checked in this session. It includes future-dated entries (for example 12/17–18/2026). It names Zephyr Special, not the supplied Zephyr Primal project. |
| `higgsfield-skill-prompt-writing.md` | General FAST/PRO prompt workflow, reference roles, blocking, camera/lens, acting, continuity, audio, troubleshooting, and audit guidance. | User-uploaded reusable guidance; not evidence that any target project used those techniques or that tools currently support them. |
| `luxury-eyewear-asset-prompts.md` | Fourteen named prompt entries for product, character, location, vehicle-placement, bedroom, and instant-camera ideas. | Prompt records only. Referenced image URLs were not downloaded or reviewed; this file is not a generated-asset inventory or proof that its examples belong to a target project. |

## 4. Source-specific notes currently in the pack

### Project and folder notes

- [`projects/dark-butterfly-target/SKILL.md`](source-pack/projects/dark-butterfly-target/SKILL.md) — metadata-only note for the supplied ID, which returns B2 Goldfish with an empty brief.
- [`projects/dark-butterfly-master-upload-source/SKILL.md`](source-pack/projects/dark-butterfly-master-upload-source/SKILL.md) — separate fetched Dark Butterfly brief for uploaded-note ID `d05cf9fa-cc82-44f5-8663-ae117d6677ba`.
- [`projects/zephyr-primal/SKILL.md`](source-pack/projects/zephyr-primal/SKILL.md) — page-text notes; no timeline or asset manifest.
- [`projects/good-boy/SKILL.md`](source-pack/projects/good-boy/SKILL.md) — page-text notes; links to the sequence map and one detailed segment note.
- [`projects/good-boy/sequence-map.md`](source-pack/projects/good-boy/sequence-map.md) — ten page-listed sequences; not a 15-scene map.
- [`projects/good-boy/segments/boss-back-room/SKILL.md`](source-pack/projects/good-boy/segments/boss-back-room/SKILL.md) — one published, shortened scene example.
- [`projects/close-enough-new-york/SKILL.md`](source-pack/projects/close-enough-new-york/SKILL.md) — page-text notes; links to eight source-bounded segment notes covering K01–K10.
- [`projects/neon-cinema-09-car-folder/SKILL.md`](source-pack/projects/neon-cinema-09-car-folder/SKILL.md) — metadata-only notes for the user-supplied 16-item folder listing.

The eight Close Enough segment files summarize only the page's `The film clip by clip` descriptions; none claims that a full clip was watched or independently reviewed.

| Source clip IDs | Separate skill file | Boundary |
|---|---|---|
| K01 | [`K01-studio/SKILL.md`](source-pack/projects/close-enough-new-york/segments/K01-studio/SKILL.md) | Studio sitting; the source later describes Jones crossing out the contact sheet. |
| K02 | [`K02-the-shot/SKILL.md`](source-pack/projects/close-enough-new-york/segments/K02-the-shot/SKILL.md) | Daytime street gunshot and Jones raising his camera. |
| K03 | [`K03-darkroom/SKILL.md`](source-pack/projects/close-enough-new-york/segments/K03-darkroom/SKILL.md) | Print develops; exact clip boundary/timecode absent. |
| K04 | [`K04-night-ride/SKILL.md`](source-pack/projects/close-enough-new-york/segments/K04-night-ride/SKILL.md) | Night ride and police-car follow. |
| K05–K06 | [`K05-K06-six-nights/SKILL.md`](source-pack/projects/close-enough-new-york/segments/K05-K06-six-nights/SKILL.md) | The page groups these two IDs; it does not map each event to one clip. |
| K07 | [`K07-the-phone/SKILL.md`](source-pack/projects/close-enough-new-york/segments/K07-the-phone/SKILL.md) | Wall of prints, contact sheet, and phone call. |
| K08 | [`K08-apartment/SKILL.md`](source-pack/projects/close-enough-new-york/segments/K08-apartment/SKILL.md) | Apartment encounter; exact camera/timing not supplied. |
| K09–K10 | [`K09-K10-floor-ending/SKILL.md`](source-pack/projects/close-enough-new-york/segments/K09-K10-floor-ending/SKILL.md) | The page groups both IDs and does not disclose their split. |

### Video notes

The following nine `SKILL.md` notes are attached to the built-in **Higgsfield Studio Cinema & Source Notes** skill. Runtime filenames begin with `source-pack_` so they remain distinct in agent workspaces. Except for the returned transcript excerpt for `38f14vHSCFo`, methods below are **upload-derived only**, not independently verified against video content.

| Video ID | Playlist position/title evidence | Source-note file |
|---|---|---|
| `38f14vHSCFo` | Masterclass #3; transcript chunks 0–2 of 26 reviewed | [`SKILL.md`](source-pack/videos/38f14vHSCFo/SKILL.md) |
| `1BzzdY-nK9A` | Masterclass #8 | [`SKILL.md`](source-pack/videos/1BzzdY-nK9A/SKILL.md) |
| `cBxKZcalwkM` | Masterclass #12 | [`SKILL.md`](source-pack/videos/cBxKZcalwkM/SKILL.md) |
| `HSON-SoFz7s` | Masterclass #21 | [`SKILL.md`](source-pack/videos/HSON-SoFz7s/SKILL.md) |
| `CHHH8tNioSc` | Masterclass #19 | [`SKILL.md`](source-pack/videos/CHHH8tNioSc/SKILL.md) |
| `ktGkJfxNN9M` | Masterclass #10 | [`SKILL.md`](source-pack/videos/ktGkJfxNN9M/SKILL.md) |
| `mu_8D93Dkik` | Masterclass #5 | [`SKILL.md`](source-pack/videos/mu_8D93Dkik/SKILL.md) |
| `sCukTWZEt7Q` | Masterclass #9 | [`SKILL.md`](source-pack/videos/sCukTWZEt7Q/SKILL.md) |
| `FRukXPBqlNo` | Masterclass #7 | [`SKILL.md`](source-pack/videos/FRukXPBqlNo/SKILL.md) |

All 25 source-pack markdown files are also copied into the master reference skill's attached-file set.

## 5. Asset, segment, and completion gaps

- No complete private Higgsfield project export, prompt history, timeline, take list, generation settings, or stable asset manifest was retrieved.
- Pages report aggregate counts (for example, GOOD BOY's portraits/locations/prompts and Close Enough's stills/takes) but do not expose a complete per-asset list. Counts are not a basis for inventing per-asset skills.
- The Love Story URL exposes a folder with 16 listed items; only thumbnail references were returned, and no item was opened or visually inspected. Do not assign image identity, scene use, or rights from a thumbnail URL alone.
- The 14 luxury-eyewear entries are prompt headings, not verified generated assets. Do not create asset SKILL.md files from them until source images/assets are supplied and reviewed.
- The supplied Dark Butterfly target ID returns a B2 Goldfish page with an empty brief; the uploaded Dark Butterfly source ID is different and returns a separate detailed brief. Do not merge their content.
- The full 5:53:10 workshop transcript has 26 retrieval chunks; only chunks 0–2 were read. Do not report full-video, full-playlist, or channel coverage.
- To continue asset-level work, obtain an owner-authorized project export or asset manifest with stable IDs, filenames, prompts, parent/segment relationships, and rights/approval status. For video segments, obtain timestamped transcript/captions or the authorized source cut and review the actual segment boundaries.
