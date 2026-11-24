/**
 * Universal Links for the SBLift iPhone app (ios-app/). iOS fetches this file to learn which of this site's
 * links open in the app instead of Safari: sign-up confirmation and password-reset emails (so the sign-in
 * finishes where it started), friend invites and shared lifts.
 *
 * Off until APPLE_TEAM_ID (the 10-character Apple Developer Team ID; public, not a secret) is set, so the
 * website is unchanged until the app ships. See docs/ios-app.md.
 */
export const dynamic = "force-dynamic";

const PATHS = ["/auth/confirm", "/auth/confirm/*", "/reset-password", "/reset-password/*", "/invite/*", "/f/*"];

export function GET() {
  const team = process.env.APPLE_TEAM_ID?.trim();
  if (!team || !/^[A-Z0-9]{10}$/.test(team)) return new Response("Not found", { status: 404 });
  const appID = `${team}.app.sblift.ios`;
  return Response.json(
    {
      applinks: { details: [{ appIDs: [appID], components: PATHS.map((p) => ({ "/": p })) }] },
      webcredentials: { apps: [appID] },
    },
    { headers: { "cache-control": "public, max-age=3600" } },
  );
}
