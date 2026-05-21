import { normalizeTargetUrl, normalizeUrlList } from "@/lib/validators/target-url";
import { TEST_CATEGORIES } from "@/types/test-categories";
import type { WizardState } from "@/types/wizard";

export function validateWizardStep1(state: WizardState): { ok: true; urls: string[] } | { ok: false; message: string } {
  const listed = normalizeUrlList(state.urls.map((u) => u.trim()).filter(Boolean));
  if (!listed.ok) return { ok: false, message: listed.error };

  if (state.devices.length === 0) {
    return { ok: false, message: "Select at least one device." };
  }
  if (state.browsers.length === 0) {
    return { ok: false, message: "Select at least one browser." };
  }

  if (state.auth.requiresLogin) {
    if (!state.auth.username.trim()) {
      return { ok: false, message: "Enter a username for authenticated testing, or turn off “requires login”." };
    }
    if (!state.auth.password) {
      return { ok: false, message: "Enter a password for authenticated testing, or turn off “requires login”." };
    }
  }

  if (state.urlPrecheckOk !== true) {
    if (state.urlPrecheckOk === false) {
      const detail = state.urlPrecheckMessage?.trim();
      return {
        ok: false,
        message: detail
          ? `URL check failed (${detail}). Fix the URLs or reachability; we will re-check automatically once the list is valid.`
          : "URL reachability check failed. Fix the issue and wait for the badge to show Reachable before continuing.",
      };
    }
    return {
      ok: false,
      message:
        "URLs look valid, but reachability has not been confirmed yet. Click Continue once to run the check, or wait for the Reachable badge.",
    };
  }

  return { ok: true, urls: listed.urls };
}

export function validateWizardStep2(state: WizardState): { ok: true } | { ok: false; message: string } {
  const anyCategory = Object.values(state.categories).some(Boolean);
  if (!anyCategory) {
    return { ok: false, message: "Select at least one category (UI, Functional, Performance, …)." };
  }

  for (const cat of TEST_CATEGORIES) {
    if (!state.categories[cat.id]) continue;
    const hasSub = cat.subTests.some((st) => state.subOptions[st.id]);
    if (!hasSub) {
      return {
        ok: false,
        message: `Category “${cat.title}” is on but no sub-tests are selected. Pick at least one check, or turn the category off.`,
      };
    }
  }

  if (state.categories.ui && state.figma.designImageUrl?.trim()) {
    const r = normalizeTargetUrl(state.figma.designImageUrl.trim());
    if (!r.ok) {
      return { ok: false, message: `Figma / design URL: ${r.error}` };
    }
  }

  return { ok: true };
}
