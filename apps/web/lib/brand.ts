/**
 * Developer credit shown in the top bar. Set the LinkedIn address in ONE place:
 * either edit LINKEDIN_URL below or set NEXT_PUBLIC_DEVELOPER_LINKEDIN at build time.
 * While it is empty the name is shown as plain text (no dead link).
 */
const LINKEDIN_URL = "";

export const DEVELOPER = {
  name: "Hrithik",
  linkedin: process.env.NEXT_PUBLIC_DEVELOPER_LINKEDIN || LINKEDIN_URL,
};
