// The sample logins from db/seed/users.json, shown on the login pages while developing only.
// Kept in a server file so they never reach the public JavaScript of the live site.
const HINTS = {
  admin: "Test login on this laptop (from db/seed/users.json): admin 9000000001 / 246810.",
  vendor:
    "Test logins on this laptop (from db/seed/users.json): Partner A 9000000101 / 101101; Partner B 9000000102 / 202202; Partner C 9000000103 / 303303.",
} as const;

export function testLoginHint(portal: keyof typeof HINTS): string | undefined {
  return process.env.NODE_ENV === "production" ? undefined : HINTS[portal];
}
