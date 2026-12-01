/** Placeholders users can put in e-mail templates. Unknown placeholders are left untouched. */
export const TEMPLATE_FIELDS = ["number", "client", "campaign", "total", "validUntil", "business"] as const;
export type TemplateVars = Partial<Record<(typeof TEMPLATE_FIELDS)[number], string>>;

export function fillTemplate(template: string, vars: TemplateVars): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars && vars[key as keyof TemplateVars] !== undefined ? String(vars[key as keyof TemplateVars]) : match));
}
