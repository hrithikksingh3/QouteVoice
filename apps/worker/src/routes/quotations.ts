import { Hono } from "hono";
import { z } from "zod";
import { type AppEnv, type Ctx, body, likePattern, pageParams, uuidParam } from "../http";
import { STATUS_NAMES, auditQuery, camelDeep, compact, insertMany, withStatusName, type Query } from "../db";
import { HttpError, conflict, notFound, validation } from "../errors";
import { enforceQuota } from "../limits";
import { calculate, round2, toCents, totalsFromSubtotals, type Totals } from "../money";
import { previewSchema, quotationSchema, sendSchema, statusSchema, type QuotationInput } from "../schemas";
import { sha256Hex } from "../security";
import { fileIdFromUrl } from "../storage";
import { buildPdf, formatMoney } from "../documents/pdf";
import { quotationEmail } from "../emailTemplate";
import { buildXlsx } from "../documents/xlsx";
import type { Attachment } from "../email";

export const quotations = new Hono<AppEnv>();

const FULL = `
SELECT to_jsonb(q.*) || jsonb_build_object(
  'Client', (SELECT to_jsonb(c.*) FROM "Clients" c WHERE c."Id"=q."ClientId"),
  'Items', COALESCE((SELECT jsonb_agg(to_jsonb(i.*) - 'Position' ORDER BY i."Position") FROM "QuotationItem" i WHERE i."QuotationId"=q."Id"),'[]'::jsonb),
  'Packages', COALESCE((SELECT jsonb_agg(to_jsonb(p.*) - 'Position' ORDER BY p."Position") FROM "QuotationPackage" p WHERE p."QuotationId"=q."Id"),'[]'::jsonb)
) AS doc FROM "Quotations" q WHERE q."Id"=$2 AND q."UserId"=$1 AND q."DeletedAt" IS NULL`;

const money = (n: number) => round2(n).toFixed(2);

async function full(c: Ctx, id: string) {
  const [row] = await c.var.deps.db.query(FULL, [c.var.userId, id]);
  return row ? withStatusName(camelDeep(row.doc)) : null;
}
async function mustFull(c: Ctx, id: string) {
  const q = await full(c, id);
  if (!q) throw notFound();
  return q;
}

const totalsOf = (q: any): Totals => calculate(q.items, q.packages, q.discountAmount, q.taxRate, q.adjustmentAmount);

function checkDates(r: QuotationInput) {
  if (r.expiryDate < r.issueDate || Number(r.issueDate.slice(0, 4)) < 2000) throw validation("Invalid dates.");
}

async function nextNumber(c: Ctx): Promise<string> {
  const db = c.var.deps.db, year = new Date().getUTCFullYear();
  const [p] = await db.query<{ QuotationPrefix: string; NumberStyle: string }>(`SELECT "QuotationPrefix","NumberStyle" FROM "Profiles" WHERE "UserId"=$1`, [c.var.userId]);
  const prefix = p?.QuotationPrefix ?? "QV-Q";
  if (p?.NumberStyle === "sequential") {
    // Atomic increment: concurrent requests can never receive the same number.
    const [n] = await db.query<{ n: number }>(`UPDATE "Profiles" SET "NextQuotationNumber"="NextQuotationNumber"+1 WHERE "UserId"=$1 RETURNING "NextQuotationNumber"-1 AS n`, [c.var.userId]);
    return `${prefix}-${year}-${String(n?.n ?? 1).padStart(4, "0")}`;
  }
  // Random suffix avoids count+1 collisions under concurrent creation.
  return `${prefix}-${year}-${crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
}

function lineQueries(id: string, items: QuotationInput["items"], packages: QuotationInput["packages"]): Query[] {
  return compact([
    insertMany("QuotationItem", ["Id", "QuotationId", "Platform", "Name", "Description", "Quantity", "UnitRate", "Position"],
      items.map((x, i) => [crypto.randomUUID(), id, x.platform, x.name, x.description, x.quantity, money(x.unitRate), i])),
    insertMany("QuotationPackage", ["Id", "QuotationId", "Name", "Description", "IndividualValue", "FinalPrice", "Position"],
      packages.map((x, i) => [crypto.randomUUID(), id, x.name, x.description, money(x.individualValue), money(x.finalPrice), i])),
  ]);
}

async function validateRequest(c: Ctx, r: QuotationInput): Promise<Totals> {
  checkDates(r);
  const totals = calculate(r.items, r.packages, r.discountAmount, r.taxRate, r.adjustmentAmount);
  const owned = await c.var.deps.db.query(`SELECT 1 FROM "Clients" WHERE "Id"=$1 AND "UserId"=$2 AND "DeletedAt" IS NULL`, [r.clientId, c.var.userId]);
  if (!owned.length) throw notFound();
  return totals;
}

const audit = (c: Ctx, id: string, type: string) => auditQuery(c.var.userId, type, "Quotation", id);

const SORTS: Record<string, string> = {
  newest: `q."CreatedAt" DESC`, oldest: `q."CreatedAt" ASC`, expiry: `q."ExpiryDate" ASC, q."CreatedAt" DESC`, number: `q."Number" ASC`, client: `cl."Name" ASC, q."CreatedAt" DESC`,
};

quotations.get("/", async c => {
  const { page, pageSize, offset } = pageParams(c);
  const params: unknown[] = [c.var.userId];
  let where = `q."UserId"=$1 AND q."DeletedAt" IS NULL`;
  const status = c.req.query("status");
  if (status) {
    const index = /^\d+$/.test(status) ? Number(status) : STATUS_NAMES.findIndex(s => s.toLowerCase() === status.toLowerCase());
    if (index < 0 || index >= STATUS_NAMES.length) throw validation();
    params.push(index); where += ` AND q."Status"=$${params.length}`;
  }
  const clientId = c.req.query("clientId");
  if (clientId) {
    if (!/^[0-9a-fA-F-]{36}$/.test(clientId)) throw validation();
    params.push(clientId); where += ` AND q."ClientId"=$${params.length}::uuid`;
  }
  const term = c.req.query("query")?.trim();
  if (term) {
    params.push(likePattern(term));
    where += ` AND (q."Number" ILIKE $${params.length} OR q."CampaignName" ILIKE $${params.length} OR cl."Name" ILIKE $${params.length} OR COALESCE(cl."Company",'') ILIKE $${params.length})`;
  }
  const order = SORTS[c.req.query("sort") ?? "newest"] ?? SORTS.newest;
  const [rows, count] = await c.var.deps.db.batch([
    { text: `SELECT to_jsonb(x) AS doc FROM (SELECT q."Id", q."Number", q."CampaignName", q."Status", q."IssueDate", q."ExpiryDate", q."Currency", cl."Name" AS "Client", cl."Company" AS "Company",
               q."DiscountAmount", q."TaxRate", q."AdjustmentAmount",
               (SELECT COALESCE(SUM(i."Quantity"*i."UnitRate"),0) FROM "QuotationItem" i WHERE i."QuotationId"=q."Id") AS "ItemsSubtotal",
               (SELECT COALESCE(SUM(p."FinalPrice"),0) FROM "QuotationPackage" p WHERE p."QuotationId"=q."Id") AS "PackagesSubtotal"
             FROM "Quotations" q JOIN "Clients" cl ON cl."Id"=q."ClientId" WHERE ${where} ORDER BY ${order} LIMIT ${pageSize} OFFSET ${offset}) x`, params },
    { text: `SELECT count(*)::int AS n FROM "Quotations" q JOIN "Clients" cl ON cl."Id"=q."ClientId" WHERE ${where}`, params },
  ]);
  const items = rows.map(r => {
    const q = withStatusName(camelDeep(r.doc));
    let total = 0;
    try { total = totalsFromSubtotals(toCents(q.itemsSubtotal), toCents(q.packagesSubtotal), toCents(q.discountAmount), toCents(q.taxRate), toCents(q.adjustmentAmount)).total; } catch { /* legacy row */ }
    return { id: q.id, number: q.number, campaignName: q.campaignName, status: q.status, issueDate: q.issueDate, expiryDate: q.expiryDate, currency: q.currency, client: q.client, company: q.company, total };
  });
  return c.json({ items, total: count[0].n, page, pageSize });
});

/** Renders a sample quotation with the user's design settings (optionally unsaved overrides) so changes can be previewed live. */
quotations.post("/preview/pdf", async c => {
  const { overrides } = await body(c, previewSchema);
  const [row] = await c.var.deps.db.query(`SELECT to_jsonb(p.*) AS doc FROM "Profiles" p WHERE "UserId"=$1`, [c.var.userId]);
  const saved = camelDeep(row?.doc) ?? {};
  const profile = { ...saved, ...Object.fromEntries(Object.entries(overrides ?? {}).filter(([, v]) => v !== undefined)) };
  const today = new Date(), inDays = (n: number) => new Date(today.getTime() + n * 86400_000).toISOString().slice(0, 10);
  const items = [
    { platform: "Instagram", name: "Reel", quantity: 2, unitRate: 15000, description: "30-second vertical video with one round of edits." },
    { platform: "Instagram", name: "Story set", quantity: 3, unitRate: 4000, description: "Three frames with link sticker." },
    { platform: "YouTube", name: "Product integration", quantity: 1, unitRate: 25000, description: "60-90 second dedicated segment." },
  ];
  const packages = [{ name: "Launch bundle", individualValue: 20000, finalPrice: 17500, description: "Bundled deliverables at a package rate." }];
  const taxRate = Number(profile.defaultTaxRate) || 18;
  const quote = {
    number: `${profile.quotationPrefix || "QV-Q"}-${today.getUTCFullYear()}-0001`, campaignName: "Summer Brand Collaboration", issueDate: inDays(0), expiryDate: inDays(Number(profile.defaultValidityDays) || 30),
    currency: profile.currency || "INR", taxRate, status: "Draft", reference: "PO-2026-014",
    terms: profile.defaultTerms || "Deliverables are subject to one round of revisions.\nUsage rights are limited to 3 months unless agreed otherwise.",
    paymentTerms: profile.defaultPaymentTerms || "50% advance, balance within 15 days of delivery.", notes: profile.defaultNotes || "Thank you for the opportunity to collaborate.",
    client: { name: "Priya Nair", company: "Acme Brands", email: "priya@acme.example", address: "12 MG Road, Bengaluru", taxInformation: "GSTIN 29ABCDE1234F1Z5" },
    items, packages,
  };
  const totals = calculate(items, packages, 5000, taxRate, 0);
  const logoId = fileIdFromUrl(profile.logoUrl);
  const logo = logoId ? (await c.var.deps.files.read(logoId).catch(() => null)) ?? undefined : undefined;
  const bytes = await buildPdf({ quote, profile, totals, creatorLogo: logo });
  return new Response(bytes as unknown as BodyInit, { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="preview.pdf"', "Cache-Control": "no-store" } });
});

const calcSchema = z.object({
  items: z.array(z.object({ quantity: z.coerce.number(), unitRate: z.coerce.number() })).max(200),
  packages: z.array(z.object({ finalPrice: z.coerce.number() })).max(200),
  discountAmount: z.coerce.number().default(0), taxRate: z.coerce.number().default(0), adjustmentAmount: z.coerce.number().default(0),
});
quotations.post("/calculate", async c => {
  const r = await body(c, calcSchema);
  return c.json(calculate(r.items, r.packages, r.discountAmount, r.taxRate, r.adjustmentAmount));
});

quotations.get("/:id", async c => {
  const q = await mustFull(c, uuidParam(c));
  return c.json({ quotation: q, totals: totalsOf(q) });
});

quotations.get("/:id/history", async c => {
  const id = uuidParam(c);
  await mustFull(c, id);
  const rows = await c.var.deps.db.query(
    `SELECT to_jsonb(x) AS doc FROM (SELECT "Type","CreatedAt" FROM "AuditEvents" WHERE "UserId"=$1 AND "EntityId"=$2 ORDER BY "CreatedAt" DESC LIMIT 100) x`, [c.var.userId, id]);
  return c.json(rows.map(r => camelDeep(r.doc)));
});

quotations.post("/", async c => {
  const r = await body(c, quotationSchema);
  await enforceQuota(c, "quotations");
  const totals = await validateRequest(c, r);
  const id = crypto.randomUUID(), number = await nextNumber(c);
  try {
    await c.var.deps.db.batch([
      { text: `INSERT INTO "Quotations" ("Id","UserId","Number","ClientId","CampaignName","IssueDate","ExpiryDate","Currency","DiscountAmount","TaxRate","AdjustmentAmount","PaymentTerms","Terms","Notes","Reference")
               VALUES ($1,$2,$3,$4,$5,$6::date,$7::date,$8,$9,$10,$11,$12,$13,$14,$15)`,
        params: [id, c.var.userId, number, r.clientId, r.campaignName, r.issueDate, r.expiryDate, r.currency, money(r.discountAmount), money(r.taxRate), money(r.adjustmentAmount), r.paymentTerms, r.terms, r.notes, r.reference] },
      ...lineQueries(id, r.items, r.packages), audit(c, id, "QUOTATION_CREATED"),
    ]);
  } catch { throw conflict(); }
  return c.json({ id, number, totals }, 201);
});

quotations.put("/:id", async c => {
  const id = uuidParam(c), r = await body(c, quotationSchema);
  const [existing] = await c.var.deps.db.query<{ Status: number }>(
    `SELECT "Status" FROM "Quotations" WHERE "Id"=$2 AND "UserId"=$1 AND "DeletedAt" IS NULL`, [c.var.userId, id]);
  if (!existing) throw notFound();
  if (existing.Status !== 0) throw conflict();
  const totals = await validateRequest(c, r);
  // The editor sends complete snapshots, so lines are replaced atomically; last valid save wins.
  await c.var.deps.db.batch([
    { text: `UPDATE "Quotations" SET "ClientId"=$3,"CampaignName"=$4,"IssueDate"=$5::date,"ExpiryDate"=$6::date,"Currency"=$7,"DiscountAmount"=$8,"TaxRate"=$9,
             "AdjustmentAmount"=$10,"PaymentTerms"=$11,"Terms"=$12,"Notes"=$13,"Reference"=$14,"UpdatedAt"=now() WHERE "Id"=$2 AND "UserId"=$1 AND "Status"=0 AND "DeletedAt" IS NULL`,
      params: [c.var.userId, id, r.clientId, r.campaignName, r.issueDate, r.expiryDate, r.currency, money(r.discountAmount), money(r.taxRate), money(r.adjustmentAmount), r.paymentTerms, r.terms, r.notes, r.reference] },
    { text: `DELETE FROM "QuotationItem" WHERE "QuotationId"=$1`, params: [id] },
    { text: `DELETE FROM "QuotationPackage" WHERE "QuotationId"=$1`, params: [id] },
    ...lineQueries(id, r.items, r.packages), audit(c, id, "QUOTATION_UPDATED"),
  ]);
  return c.json({ quotation: await mustFull(c, id), totals });
});

const TRANSITIONS: Record<string, string[]> = {
  Draft: ["Cancelled"], Generated: ["Cancelled", "Expired"],
  Sent: ["Accepted", "Rejected", "Expired", "Cancelled"], Viewed: ["Accepted", "Rejected", "Expired", "Cancelled"],
};

quotations.post("/:id/status", async c => {
  const id = uuidParam(c), { status } = await body(c, statusSchema);
  const q = await mustFull(c, id);
  const today = new Date().toISOString().slice(0, 10);
  if (!(TRANSITIONS[q.status] ?? []).includes(status) || (status === "Expired" && q.expiryDate >= today)) throw conflict();
  await c.var.deps.db.batch([
    { text: `UPDATE "Quotations" SET "Status"=$3,"UpdatedAt"=now() WHERE "Id"=$2 AND "UserId"=$1 AND "Status"=$4`, params: [c.var.userId, id, STATUS_NAMES.indexOf(status), STATUS_NAMES.indexOf(q.status)] },
    audit(c, id, "QUOTATION_" + status.toUpperCase()),
  ]);
  return c.json({ status });
});

/** Permanent deletion of any owned quotation, whatever its status (the UI asks for confirmation). */
const deletionQueries = (userId: string, ids: string[]): Query[] => [
  { text: `DELETE FROM "EmailDeliveries" WHERE "QuotationId" = ANY($2::uuid[]) AND "QuotationId" IN (SELECT "Id" FROM "Quotations" WHERE "UserId"=$1)`, params: [userId, ids] },
  { text: `DELETE FROM "Quotations" WHERE "Id" = ANY($2::uuid[]) AND "UserId"=$1 RETURNING "Id"`, params: [userId, ids] },
];

quotations.post("/bulk-delete", async c => {
  const { ids } = await body(c, z.object({ ids: z.array(z.string().uuid()).min(1).max(100) }));
  const unique = [...new Set(ids.map(i => i.toLowerCase()))];
  const [, removed] = await c.var.deps.db.batch([...deletionQueries(c.var.userId, unique), auditQuery(c.var.userId, "QUOTATIONS_BULK_DELETED", "Quotation")]);
  return c.json({ deleted: removed.length });
});

quotations.delete("/:id", async c => {
  const id = uuidParam(c);
  const [, removed] = await c.var.deps.db.batch([...deletionQueries(c.var.userId, [id]), audit(c, id, "QUOTATION_DELETED")]);
  if (!removed.length) throw notFound();
  return c.body(null, 204);
});

const safeName = (number: string, ext: string) => `quotation-${number.replace(/[^A-Za-z0-9-]/g, "")}.${ext}`;
const MIME = { pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } as const;

async function render(c: Ctx, q: any, format: "pdf" | "xlsx") {
  const [profileRow] = await c.var.deps.db.query(`SELECT to_jsonb(p.*) AS doc FROM "Profiles" p WHERE "UserId"=$1`, [c.var.userId]);
  const profile = camelDeep(profileRow?.doc);
  const totals = totalsOf(q);
  if (format === "xlsx") return buildXlsx({ quote: q, profile, totals });
  const logo = async (url?: string | null) => {
    const id = fileIdFromUrl(url);
    return id ? (await c.var.deps.files.read(id).catch(() => null)) ?? undefined : undefined;
  };
  return buildPdf({ quote: q, profile, totals, creatorLogo: await logo(profile.logoUrl), clientLogo: await logo(q.client?.logoUrl) });
}

quotations.post("/:id/generate/:format", async c => {
  const id = uuidParam(c), format = c.req.param("format");
  if (format !== "pdf" && format !== "xlsx") throw validation();
  const q = await mustFull(c, id);
  const bytes = await render(c, q, format);
  // Downloading a sent/accepted quotation must never reset its business status.
  await c.var.deps.db.batch(compact([
    q.status === "Draft" ? { text: `UPDATE "Quotations" SET "Status"=1,"UpdatedAt"=now() WHERE "Id"=$2 AND "UserId"=$1 AND "Status"=0`, params: [c.var.userId, id] } : null,
    audit(c, id, "QUOTATION_GENERATED"),
  ]));
  return new Response(bytes as unknown as BodyInit, { headers: {
    "Content-Type": MIME[format], "Content-Disposition": `attachment; filename="${safeName(q.number, format)}"`, "Cache-Control": "no-store",
  } });
});

quotations.post("/:id/send", async c => {
  const id = uuidParam(c), r = await body(c, sendSchema), db = c.var.deps.db;
  // Only people who proved they own an inbox can send e-mail through the platform (stops bots using it as a spam relay).
  if (c.env.REQUIRE_VERIFIED_EMAIL !== "false") {
    const [owner] = await db.query<{ EmailVerified: boolean }>(`SELECT "EmailVerified" FROM "Users" WHERE "Id"=$1`, [c.var.userId]);
    if (!owner?.EmailVerified) throw new HttpError(403, "EMAIL_NOT_VERIFIED", "Please verify your email address before sending quotations.");
  }
  const q = await mustFull(c, id);
  if (!["Draft", "Generated", "Sent"].includes(q.status)) throw conflict();
  // Scope provider keys to owner and quotation: never disclose another tenant's delivery.
  const key = (await sha256Hex(`${c.var.userId}:${id}:${r.idempotencyKey}`)).toUpperCase();
  const [prior] = await db.query<{ Id: string; Status: string }>(`SELECT "Id","Status" FROM "EmailDeliveries" WHERE "QuotationId"=$1 AND "IdempotencyKey"=$2`, [id, key]);
  if (prior) return c.json({ deliveryId: prior.Id, status: prior.Status, replayed: true });

  const files: Attachment[] = [{ name: safeName(q.number, "pdf"), bytes: await render(c, q, "pdf"), contentType: MIME.pdf }];
  if (r.includeExcel) files.push({ name: safeName(q.number, "xlsx"), bytes: await render(c, q, "xlsx"), contentType: MIME.xlsx });

  const deliveryId = crypto.randomUUID();
  // Claim the unique key before making the external side effect.
  try {
    await db.query(`INSERT INTO "EmailDeliveries" ("Id","QuotationId","IdempotencyKey","Recipient") VALUES ($1,$2,$3,$4)`, [deliveryId, id, key, r.recipient]);
  } catch { throw conflict(); }
  let status = "failed";
  try {
    const [brand] = await db.query<{ BusinessName: string | null; Name: string; BrandColor: string | null }>(`SELECT "BusinessName","Name","BrandColor" FROM "Profiles" WHERE "UserId"=$1`, [c.var.userId]);
    const html = quotationEmail({ business: brand?.BusinessName || brand?.Name || "Your service provider", color: brand?.BrandColor ?? undefined, message: r.message, number: q.number, campaign: q.campaignName,
      validUntil: String(q.expiryDate), total: formatMoney(totalsOf(q).total, q.currency), excel: r.includeExcel });
    const messageId = await c.var.deps.email.send(r.recipient, r.subject, r.message, files, key, html);
    status = "sent";
    await db.batch([
      { text: `UPDATE "EmailDeliveries" SET "Status"='sent',"ProviderMessageId"=$2 WHERE "Id"=$1`, params: [deliveryId, messageId] },
      { text: `UPDATE "Quotations" SET "Status"=2,"UpdatedAt"=now() WHERE "Id"=$2 AND "UserId"=$1 AND "Status" IN (0,1,2)`, params: [c.var.userId, id] },
      audit(c, id, "QUOTATION_SENT"),
    ]);
  } catch (error) {
    if (status === "sent") throw error; // provider accepted; bookkeeping failed -> surface as 500
    console.warn(`Quotation email failed: ${String((error as Error)?.message).slice(0, 120)}`); // our own messages only: never provider bodies
    await db.batch([
      { text: `UPDATE "EmailDeliveries" SET "Status"='failed',"FailureReason"=$2 WHERE "Id"=$1`, params: [deliveryId, "The email provider could not confirm delivery."] },
      audit(c, id, "QUOTATION_EMAIL_FAILED"),
    ]);
  }
  return c.json({ deliveryId, status });
});

quotations.post("/:id/duplicate", async c => {
  const id = uuidParam(c), source = await mustFull(c, id);
  await enforceQuota(c, "quotations");
  const copyId = crypto.randomUUID(), number = await nextNumber(c);
  const day = new Date(); const expiry = new Date(day.getTime() + 30 * 86400_000);
  await c.var.deps.db.batch([
    { text: `INSERT INTO "Quotations" ("Id","UserId","Number","ClientId","CampaignName","IssueDate","ExpiryDate","Currency","DiscountAmount","TaxRate","AdjustmentAmount","PaymentTerms","Terms","Notes","Reference")
             VALUES ($1,$2,$3,$4,$5,$6::date,$7::date,$8,$9,$10,$11,$12,$13,$14,$15)`,
      params: [copyId, c.var.userId, number, source.clientId, source.campaignName, day.toISOString().slice(0, 10), expiry.toISOString().slice(0, 10), source.currency,
        money(source.discountAmount), money(source.taxRate), money(source.adjustmentAmount), source.paymentTerms, source.terms, source.notes, source.reference ?? null] },
    ...lineQueries(copyId, source.items, source.packages), audit(c, copyId, "QUOTATION_CREATED"),
  ]);
  return c.json({ id: copyId, number }, 201);
});

