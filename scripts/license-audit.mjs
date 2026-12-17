import { runLicenseAudit } from "../packages/core/src/license-audit.ts";

const report = runLicenseAudit(process.cwd());
console.log(JSON.stringify(report, null, 2));
if (!report.passed) {
  console.error("Commercial license audit FAILED.");
  process.exit(1);
}
console.log(`\nPASS: ${report.commercialSafeCount}/${report.totalPackages} npm dependencies verified commercially permissive (0 PolyForm/GPL/non-MIT).`);
