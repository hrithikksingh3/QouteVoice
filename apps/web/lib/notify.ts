/**
 * One place that knows the friendly success message for every mutating API call, so every action in the app
 * gives the user feedback. `null` = deliberately silent (autosave, live pricing, downloads that toast themselves).
 */
const RULES: [RegExp, string | null][] = [
  // silent on purpose
  [/^POST \/quotations\/calculate$/, null], [/^PUT \/quotations\/[^/]+$/, null], [/^POST \/quotations$/, null], [/^POST \/auth\/refresh$/, null],
  [/^POST \/quotations\/preview\/pdf$/, null], [/^POST \/quotations\/[^/]+\/generate\//, null], [/^POST \/quotations\/[^/]+\/send$/, null],
  [/^GET /, null],
  // account
  [/^POST \/auth\/login$/, "Welcome back!"], [/^POST \/auth\/register$/, "Account created. Welcome to QuoteVoice!"], [/^POST \/auth\/logout$/, "You have been signed out."],
  [/^POST \/auth\/forgot-password$/, "If that email has an account, a reset link is on its way."], [/^POST \/auth\/reset-password$/, "Password updated. You can sign in now."],
  [/^POST \/auth\/verify-email$/, "Email verified."], [/^POST \/auth\/request-verification$/, "Verification email requested. Check your inbox."],
  [/^POST \/account\/change-password$/, "Password changed. Your other devices were signed out."], [/^POST \/account\/logout-all$/, "Signed out of all devices."],
  [/^POST \/account\/delete$/, "Your account was deleted."], [/^POST \/account\/purge-archived$/, "Archived items were permanently removed."],
  // data
  [/^POST \/clients\/[^/]+\/logo$/, "Client logo updated."], [/^POST \/clients$/, "Client added."], [/^PUT \/clients\//, "Client updated."], [/^DELETE \/clients\//, "Client deleted."],
  [/^POST \/deliverables\/starter$/, "Suggested services added. Set your rates and mark them active."], [/^POST \/deliverables$/, "Service added."],
  [/^PUT \/deliverables\//, "Service updated."], [/^DELETE \/deliverables\//, "Service deleted."],
  [/^POST \/packages$/, "Package created."], [/^PUT \/packages\//, "Package updated."], [/^DELETE \/packages\//, "Package deleted."],
  [/^POST \/profile\/logo$/, "Logo updated."], [/^PUT \/profile$/, "Settings saved."],
  [/^POST \/social-(platforms|profiles)$/, "Saved."], [/^PUT \/social-(platforms|profiles)\//, "Changes saved."], [/^DELETE \/social-(platforms|profiles)\//, "Removed."],
  [/^POST \/quotations\/[^/]+\/status$/, "Quotation status updated."], [/^POST \/quotations\/[^/]+\/duplicate$/, "Duplicated as a new draft."],
  [/^POST \/quotations\/bulk-delete$/, "Selected quotations deleted."], [/^DELETE \/quotations\//, "Quotation deleted."],
  // admin
  [/^POST \/admin\/users\/[^/]+\/disable$/, "User disabled and signed out."], [/^POST \/admin\/users\/[^/]+\/enable$/, "User enabled."], [/^DELETE \/admin\/users\//, "User deleted."],
  [/^POST \/admin\/invites$/, "Invitation code created."], [/^DELETE \/admin\/invites\//, "Invitation revoked."], [/^PUT \/admin\/settings$/, "Signup settings saved."],
  [/^POST \/admin\/cleanup$/, "Clean-up finished."],
];

export function describeMutation(method: string, path: string): string | null {
  const clean = path.split("?")[0];
  if (method === "GET") return null;
  const key = `${method} ${clean}`;
  for (const [pattern, message] of RULES) if (pattern.test(key)) return message;
  return "Done.";
}
