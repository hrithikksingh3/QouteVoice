import { passwordStrength } from "@/lib/strength";

const COLORS = ["#d1d5db", "#ef4444", "#f59e0b", "#84cc16", "#16a34a"];

export function PasswordMeter({ value }: { value: string }) {
  if (!value) return null;
  const { score, label } = passwordStrength(value);
  return <div aria-live="polite"><div className="strength" role="presentation"><i style={{ width: `${(score + 1) * 20}%`, background: COLORS[score] }} /></div>
    <div className="strength-label">Password strength: <b>{label}</b></div></div>;
}
