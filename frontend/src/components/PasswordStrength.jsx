import { Check, X } from "lucide-react";

// The same rules the backend checks (schemas.py): 8+ characters, a letter and a number.
// eslint-disable-next-line react-refresh/only-export-components
export function passwordRules(password) {
  return [
    { label: "At least 8 characters", ok: password.length >= 8 },
    { label: "Contains a letter", ok: /[A-Za-z]/.test(password) },
    { label: "Contains a number", ok: /\d/.test(password) },
  ];
}

// First rule that is not met (shown as the form error), or "" when the password is fine.
// eslint-disable-next-line react-refresh/only-export-components
export function passwordProblem(password) {
  if (!password) return "Password is required";
  if (password.length > 72) return "Password is too long (max 72 characters)";
  const missing = passwordRules(password).find((rule) => !rule.ok);
  return missing ? `Password needs: ${missing.label.toLowerCase()}` : "";
}

// 0-4 score for the coloured bar: rules met + a bonus for long passwords or symbols.
function strengthScore(password) {
  if (!password) return 0;
  const rulesMet = passwordRules(password).filter((rule) => rule.ok).length;
  const bonus = password.length >= 12 || (/[^A-Za-z0-9]/.test(password) && /[A-Z]/.test(password)) ? 1 : 0;
  return Math.min(4, rulesMet + (rulesMet === 3 ? bonus : 0));
}

const LEVELS = [
  { label: "", bar: "bg-slate-200", text: "text-slate-400" },
  { label: "Weak", bar: "bg-red-500", text: "text-red-600" },
  { label: "Fair", bar: "bg-amber-500", text: "text-amber-600" },
  { label: "Good", bar: "bg-blue-500", text: "text-blue-600" },
  { label: "Strong", bar: "bg-emerald-500", text: "text-emerald-600" },
];

/** Live strength bar + checklist shown under a "new password" field. */
function PasswordStrength({ password, id }) {
  const score = strengthScore(password);
  const level = LEVELS[score];
  return (
    <div id={id} className="mt-2" aria-live="polite">
      {/* 4-part bar that fills up as the password gets stronger */}
      <div className="flex gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className={`h-1.5 flex-1 rounded-full ${i <= score ? level.bar : "bg-slate-200"}`} />
        ))}
      </div>
      {password && <p className={`mt-1 text-xs font-semibold ${level.text}`}>Password strength: {level.label}</p>}
      {/* Each rule turns green with a tick when it is met */}
      <ul className="mt-1.5 space-y-0.5">
        {passwordRules(password).map((rule) => (
          <li key={rule.label} className={`flex items-center gap-1.5 text-xs ${rule.ok ? "text-emerald-600" : "text-slate-500"}`}>
            {rule.ok ? <Check size={13} /> : <X size={13} />}
            {rule.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default PasswordStrength;
