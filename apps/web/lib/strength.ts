/** A deliberately simple, dependency-free strength estimate (0-4). Length matters most; common patterns are penalised. */
const COMMON = ["password", "qwerty", "123456", "letmein", "welcome", "admin", "iloveyou", "abc123", "quotevoice"];

export function passwordStrength(password: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!password) return { score: 0, label: "" };
  let points = Math.min(password.length, 24) / 24 * 3; // up to 3 points for length
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(password)).length;
  points += (classes - 1) * 0.35;
  if (/(.)\1{3,}/.test(password)) points -= 1;
  if (COMMON.some(w => password.toLowerCase().includes(w))) points -= 1.5;
  if (new Set(password).size < 6) points -= 1;
  if (password.length < 12) points = Math.min(points, 1.4);
  const score = Math.max(0, Math.min(4, Math.round(points))) as 0 | 1 | 2 | 3 | 4;
  return { score, label: ["Too weak", "Weak", "Fair", "Good", "Strong"][score] };
}
