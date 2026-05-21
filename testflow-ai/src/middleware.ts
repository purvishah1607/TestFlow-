export { default } from "next-auth/middleware";

/**
 * Require sign-in for the testing wizard, live runs, reports, and dashboard.
 * Public: home, login, register, forgot/reset password, shared reports (/share/*), API routes, static assets.
 */
export const config = {
  matcher: ["/dashboard/:path*", "/runs/:path*"],
};
