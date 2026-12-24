import test from "node:test";
import assert from "node:assert/strict";
import {
  HIGGSFIELD_REFERENCE_FILES,
  HIGGSFIELD_REFERENCE_SKILL_IDS,
  HIGGSFIELD_SOURCE_PACK_FILES,
  readHiggsfieldReferenceFile,
} from "../src/higgsfield-reference-skills.js";

test("Higgsfield reference resources resolve and the source index is bundled", async () => {
  assert.equal(HIGGSFIELD_REFERENCE_FILES.length, 29);
  assert.equal(HIGGSFIELD_SOURCE_PACK_FILES.length, 25);
  assert.equal(new Set(HIGGSFIELD_REFERENCE_FILES.map((file) => file.id)).size, HIGGSFIELD_REFERENCE_FILES.length);
  assert.equal(new Set(HIGGSFIELD_REFERENCE_FILES.map((file) => file.name)).size, HIGGSFIELD_REFERENCE_FILES.length);
  const contents = await Promise.all(HIGGSFIELD_REFERENCE_FILES.map((file) => readHiggsfieldReferenceFile(file)));
  for (const content of contents) assert.ok(content.length > 100, "bundled reference has content");

  const index = contents[HIGGSFIELD_REFERENCE_FILES.findIndex((file) => file.name === "higgsfield-source-index.md")];
  assert.ok(index);
  assert.match(index!, /hf-dark-butterfly-target/);
  assert.match(index!, /38f14vHSCFo/);
  assert.match(index!, /USER-SUPPLIED NOTES — NOT INDEPENDENTLY VERIFIED/);
  assert.equal(
    HIGGSFIELD_REFERENCE_FILES.filter((file) => file.skillId === HIGGSFIELD_REFERENCE_SKILL_IDS.masterCinema).length,
    2 + HIGGSFIELD_SOURCE_PACK_FILES.length,
  );
});

test("Higgsfield reference loader rejects unregistered attachments", async () => {
  const known = HIGGSFIELD_REFERENCE_FILES[0]!;
  await assert.rejects(
    readHiggsfieldReferenceFile({ ...known, id: "unknown", name: "not-a-reference.md" }),
    /Unknown Higgsfield reference file/,
  );
});
