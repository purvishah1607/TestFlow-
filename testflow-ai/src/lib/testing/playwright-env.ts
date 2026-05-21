/**
 * Visible browser for local demos / debugging.
 *   PowerShell: $env:TESTFLOW_HEADED="1"; npm run smoke:preset-url
 *   bash: TESTFLOW_HEADED=1 npm run smoke:preset-url
 */
export function isPlaywrightHeaded(): boolean {
  const h = process.env.TESTFLOW_HEADED?.trim().toLowerCase();
  if (h === "1" || h === "true" || h === "yes") return true;
  if (process.env.PWDEBUG === "1") return true;
  return false;
}

export function playwrightLaunchOptions(): { headless: boolean } {
  return { headless: !isPlaywrightHeaded() };
}
