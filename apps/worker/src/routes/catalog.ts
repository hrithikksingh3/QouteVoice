import { Hono } from "hono";
import { type AppEnv, type Ctx, body, likePattern, pageParams, uuidParam } from "../http";
import { auditQuery, camelDeep, compact, insertMany, type Query } from "../db";
import { HttpError, conflict, notFound, validation } from "../errors";
import { clientSchema, deliverableSchema, packageSchema, platformSchema, profileSchema, socialProfileSchema } from "../schemas";
import { MAX_IMAGE_BYTES, fileIdFromUrl } from "../storage";
import { enforceQuota } from "../limits";
import { STARTER_SERVICES } from "../starter";

export const catalog = new Hono<AppEnv>();

const doc = (rows: Record<string, unknown>[]) => rows.map(r => camelDeep(r.doc));
const one = (rows: Record<string, unknown>[]) => (rows.length ? camelDeep(rows[0].doc) : null);

async function readLogo(c: Ctx): Promise<{ bytes: Uint8Array; type: string }> {
  const form = await c.req.parseBody();
  const file = form["file"];
  if (!(file instanceof File) || file.size === 0) throw new HttpError(400, "VALIDATION_ERROR", "Choose an image to upload.");
  if (file.size > MAX_IMAGE_BYTES) throw new HttpError(413, "TOO_LARGE", "This file is too large.");
  return { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type };
}

// ---------------- Profile ----------------
const PROFILE = `SELECT to_jsonb(p.*) AS doc FROM "Profiles" p WHERE p."UserId"=$1`;

catalog.get("/profile", async c => {
  const profile = one(await c.var.deps.db.query(PROFILE, [c.var.userId]));
  if (!profile) throw notFound();
  return c.json(profile);
});

const PROFILE_OPTIONAL: Record<string, string> = {
  contactEmail: "ContactEmail", defaultTaxRate: "DefaultTaxRate", defaultValidityDays: "DefaultValidityDays", defaultNotes: "DefaultNotes",
  paymentInstructions: "PaymentInstructions", pdfFooterNote: "PdfFooterNote", showAmountInWords: "ShowAmountInWords",
  showSignatureLine: "ShowSignatureLine", emailSubjectTemplate: "EmailSubjectTemplate", emailMessageTemplate: "EmailMessageTemplate", numberStyle: "NumberStyle",
  pdfTemplate: "PdfTemplate", pdfTitle: "PdfTitle", pdfPaper: "PdfPaper", pdfDensity: "PdfDensity", pdfDateFormat: "PdfDateFormat", pdfCurrencyStyle: "PdfCurrencyStyle",
  pdfShowLineNumbers: "PdfShowLineNumbers", pdfShowPlatformTags: "PdfShowPlatformTags", pdfLogoPosition: "PdfLogoPosition", pdfLogoSize: "PdfLogoSize", pdfWatermarkStatus: "PdfWatermarkStatus",
};

catalog.put("/profile", async c => {
  const r = await body(c, profileSchema), id = c.var.userId;
  const params: unknown[] = [id, r.name, r.businessName, r.phone, r.website, r.address, r.taxIdentifier, r.currency, r.timezone, r.quotationPrefix, r.defaultTerms, r.defaultPaymentTerms, r.brandColor];
  let extra = "";
  for (const [key, column] of Object.entries(PROFILE_OPTIONAL)) {
    const value = (r as Record<string, unknown>)[key];
    if (value !== undefined) { params.push(value); extra += `,"${column}"=$${params.length}`; }
  }
  const [, rows] = await c.var.deps.db.batch([
    { text: `UPDATE "Profiles" SET "Name"=$2,"BusinessName"=$3,"Phone"=$4,"Website"=$5,"Address"=$6,"TaxIdentifier"=$7,"Currency"=$8,
             "Timezone"=$9,"QuotationPrefix"=$10,"DefaultTerms"=$11,"DefaultPaymentTerms"=$12,"BrandColor"=$13${extra},"UpdatedAt"=now() WHERE "UserId"=$1`, params },
    { text: PROFILE, params: [id] },
    auditQuery(id, "PROFILE_UPDATED", "CreatorProfile"),
  ]);
  return c.json(camelDeep(rows[0].doc));
});

catalog.post("/profile/logo", async c => {
  const { bytes, type } = await readLogo(c);
  const stored = await c.var.deps.files.storeImage(bytes, type, c.var.userId);
  const [previous] = await c.var.deps.db.query<{ LogoUrl: string | null }>(`SELECT "LogoUrl" FROM "Profiles" WHERE "UserId"=$1`, [c.var.userId]);
  const [, rows] = await c.var.deps.db.batch([
    { text: `UPDATE "Profiles" SET "LogoUrl"=$2,"UpdatedAt"=now() WHERE "UserId"=$1`, params: [c.var.userId, stored.url] },
    { text: PROFILE, params: [c.var.userId] },
    auditQuery(c.var.userId, "PROFILE_LOGO_UPDATED", "CreatorProfile"),
  ]);
  const oldId = fileIdFromUrl(previous?.LogoUrl); // keep the free KV store tidy: the replaced logo is deleted
  if (oldId) await c.var.deps.files.delete(oldId).catch(() => undefined);
  return c.json(camelDeep(rows[0].doc));
});

// ---------------- Clients ----------------
const CLIENT_OWNED = `"UserId"=$1 AND "DeletedAt" IS NULL`;
const getClient = async (c: Ctx, id: string) =>
  one(await c.var.deps.db.query(`SELECT to_jsonb(c.*) AS doc FROM "Clients" c WHERE "Id"=$2 AND ${CLIENT_OWNED}`, [c.var.userId, id]));

catalog.get("/clients", async c => {
  const { page, pageSize, offset } = pageParams(c);
  const term = c.req.query("query")?.trim();
  const where = `${CLIENT_OWNED}` + (term ? ` AND ("Name" ILIKE $2 OR COALESCE("Company",'') ILIKE $2 OR COALESCE("Email",'') ILIKE $2)` : "");
  const base = term ? [c.var.userId, likePattern(term)] : [c.var.userId];
  const order = ({ name: `c."Name"`, newest: `c."CreatedAt" DESC`, oldest: `c."CreatedAt"`, company: `COALESCE(c."Company", c."Name")` } as Record<string, string>)[c.req.query("sort") ?? "name"] ?? `c."Name"`;
  const [rows, count] = await c.var.deps.db.batch([
    { text: `SELECT to_jsonb(x) AS doc FROM (SELECT c.*, (SELECT count(*)::int FROM "Quotations" q WHERE q."ClientId"=c."Id" AND q."DeletedAt" IS NULL) AS "QuotationCount"
             FROM "Clients" c WHERE ${where} ORDER BY ${order} LIMIT ${pageSize} OFFSET ${offset}) x`, params: base },
    { text: `SELECT count(*)::int AS n FROM "Clients" WHERE ${where}`, params: base },
  ]);
  return c.json({ items: doc(rows), total: count[0].n, page, pageSize });
});

catalog.post("/clients", async c => {
  const r = await body(c, clientSchema), id = crypto.randomUUID();
  await enforceQuota(c, "clients");
  await c.var.deps.db.batch([
    { text: `INSERT INTO "Clients" ("Id","UserId","Name","Company","Email","Phone","Address","TaxInformation","Notes") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      params: [id, c.var.userId, r.name, r.company, r.email, r.phone, r.address, r.taxInformation, r.notes] },
    auditQuery(c.var.userId, "CLIENT_CREATED", "Client", id),
  ]);
  return c.json(await getClient(c, id), 201);
});

catalog.get("/clients/:id", async c => {
  const client = await getClient(c, uuidParam(c));
  if (!client) throw notFound();
  return c.json(client);
});

catalog.put("/clients/:id", async c => {
  const id = uuidParam(c), r = await body(c, clientSchema);
  const [updated] = await c.var.deps.db.batch([
    { text: `UPDATE "Clients" SET "Name"=$3,"Company"=$4,"Email"=$5,"Phone"=$6,"Address"=$7,"TaxInformation"=$8,"Notes"=$9,"UpdatedAt"=now()
             WHERE "Id"=$2 AND ${CLIENT_OWNED} RETURNING "Id"`, params: [c.var.userId, id, r.name, r.company, r.email, r.phone, r.address, r.taxInformation, r.notes] },
    auditQuery(c.var.userId, "CLIENT_UPDATED", "Client", id),
  ]);
  if (!updated.length) throw notFound();
  return c.json(await getClient(c, id));
});

catalog.post("/clients/:id/logo", async c => {
  const id = uuidParam(c);
  if (!(await getClient(c, id))) throw notFound();
  const { bytes, type } = await readLogo(c);
  const stored = await c.var.deps.files.storeImage(bytes, type, c.var.userId);
  const [previous] = await c.var.deps.db.query<{ LogoUrl: string | null }>(`SELECT "LogoUrl" FROM "Clients" WHERE "Id"=$1 AND "UserId"=$2`, [id, c.var.userId]);
  await c.var.deps.db.batch([
    { text: `UPDATE "Clients" SET "LogoUrl"=$3,"UpdatedAt"=now() WHERE "Id"=$2 AND ${CLIENT_OWNED}`, params: [c.var.userId, id, stored.url] },
    auditQuery(c.var.userId, "CLIENT_LOGO_UPDATED", "Client", id),
  ]);
  const oldId = fileIdFromUrl(previous?.LogoUrl);
  if (oldId) await c.var.deps.files.delete(oldId).catch(() => undefined);
  return c.json(await getClient(c, id));
});

/** Permanent deletion (keeps the free database small). A client with quotations needs ?cascade=1. */
catalog.delete("/clients/:id", async c => {
  const id = uuidParam(c), u = c.var.userId, db = c.var.deps.db;
  const [row] = await db.query<{ n: number; LogoUrl: string | null }>(
    `SELECT (SELECT count(*)::int FROM "Quotations" q WHERE q."ClientId"=c."Id" AND q."DeletedAt" IS NULL) AS n, c."LogoUrl" FROM "Clients" c WHERE c."Id"=$2 AND c."UserId"=$1`, [u, id]);
  if (!row) throw notFound();
  if (row.n > 0 && c.req.query("cascade") !== "1")
    throw new HttpError(409, "CLIENT_HAS_QUOTATIONS", `This client has ${row.n} quotation${row.n === 1 ? "" : "s"}.`, { quotations: row.n });
  await db.batch([
    { text: `DELETE FROM "EmailDeliveries" WHERE "QuotationId" IN (SELECT "Id" FROM "Quotations" WHERE "ClientId"=$2 AND "UserId"=$1)`, params: [u, id] },
    { text: `DELETE FROM "Quotations" WHERE "ClientId"=$2 AND "UserId"=$1`, params: [u, id] },
    { text: `DELETE FROM "Clients" WHERE "Id"=$2 AND "UserId"=$1`, params: [u, id] },
    auditQuery(u, "CLIENT_DELETED", "Client", id),
  ]);
  const logoId = fileIdFromUrl(row.LogoUrl);
  if (logoId) await c.var.deps.files.delete(logoId).catch(() => undefined);
  return c.body(null, 204);
});

// ---------------- Deliverables ----------------
const DELIVERABLE = (extra = "") => `SELECT to_jsonb(d.*) AS doc FROM "Deliverables" d WHERE "UserId"=$1 AND "DeletedAt" IS NULL ${extra}`;
const deliverableParams = (userId: string, id: string, r: ReturnType<typeof deliverableSchema.parse>) =>
  [userId, id, r.platform, r.name, r.defaultRate, r.currency, r.description, r.active, r.displayOrder, r.durationMinutes, r.revisionCount, r.notes];

catalog.get("/deliverables", async c => {
  const platform = c.req.query("platform");
  const rows = await c.var.deps.db.query(
    DELIVERABLE(platform ? `AND "Platform"=$2 ORDER BY "Platform","DisplayOrder"` : `ORDER BY "Platform","DisplayOrder"`),
    platform ? [c.var.userId, platform] : [c.var.userId]);
  return c.json(doc(rows));
});

catalog.post("/deliverables", async c => {
  const r = await body(c, deliverableSchema), id = crypto.randomUUID();
  await enforceQuota(c, "services");
  const [, rows] = await c.var.deps.db.batch([
    { text: `INSERT INTO "Deliverables" ("UserId","Id","Platform","Name","DefaultRate","Currency","Description","Active","DisplayOrder","DurationMinutes","RevisionCount","Notes")
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, params: deliverableParams(c.var.userId, id, r) },
    { text: DELIVERABLE(`AND "Id"=$2`), params: [c.var.userId, id] },
    auditQuery(c.var.userId, "DELIVERABLE_CREATED", "Deliverable", id),
  ]);
  return c.json(camelDeep(rows[0].doc), 201);
});

// Adds the suggested services that are missing. Idempotent; created inactive at rate 0 until the user prices them.
catalog.post("/deliverables/starter", async c => {
  const db = c.var.deps.db;
  const [profile] = await db.query<{ Currency: string }>(`SELECT "Currency" FROM "Profiles" WHERE "UserId"=$1`, [c.var.userId]);
  const existing = new Set((await db.query<{ Platform: string; Name: string }>(
    `SELECT "Platform","Name" FROM "Deliverables" WHERE "UserId"=$1 AND "DeletedAt" IS NULL`, [c.var.userId])).map(r => `${r.Platform}|${r.Name}`));
  const rows: unknown[][] = [];
  Object.entries(STARTER_SERVICES).forEach(([platform, names], p) => names.forEach((name, i) => {
    if (!existing.has(`${platform}|${name}`))
      rows.push([crypto.randomUUID(), c.var.userId, platform, name, "0.00", profile?.Currency ?? "INR", false, p * 100 + i,
        "Suggested service: set your rate, then mark it active."]);
  }));
  if (rows.length) await enforceQuota(c, "services", rows.length);
  const insert = insertMany("Deliverables", ["Id", "UserId", "Platform", "Name", "DefaultRate", "Currency", "Active", "DisplayOrder", "Notes"], rows);
  if (insert) await db.batch([insert, auditQuery(c.var.userId, "DELIVERABLES_STARTER_ADDED", "Deliverable")]);
  return c.json(doc(await db.query(DELIVERABLE(`ORDER BY "Platform","DisplayOrder"`), [c.var.userId])), insert ? 201 : 200);
});

catalog.put("/deliverables/:id", async c => {
  const id = uuidParam(c), r = await body(c, deliverableSchema);
  const [updated, rows] = await c.var.deps.db.batch([
    { text: `UPDATE "Deliverables" SET "Platform"=$3,"Name"=$4,"DefaultRate"=$5,"Currency"=$6,"Description"=$7,"Active"=$8,"DisplayOrder"=$9,
             "DurationMinutes"=$10,"RevisionCount"=$11,"Notes"=$12,"UpdatedAt"=now() WHERE "Id"=$2 AND "UserId"=$1 AND "DeletedAt" IS NULL RETURNING "Id"`,
      params: deliverableParams(c.var.userId, id, r) },
    { text: DELIVERABLE(`AND "Id"=$2`), params: [c.var.userId, id] },
  ]);
  if (!updated.length) throw notFound();
  return c.json(camelDeep(rows[0].doc));
});

/** A service used in packages needs ?force=1 (it is then removed from those packages). */
catalog.delete("/deliverables/:id", async c => {
  const id = uuidParam(c), u = c.var.userId, db = c.var.deps.db;
  const [row] = await db.query<{ n: number }>(
    `SELECT (SELECT count(DISTINCT i."ServicePackageId")::int FROM "PackageItem" i JOIN "Packages" p ON p."Id"=i."ServicePackageId" WHERE i."DeliverableId"=d."Id" AND p."DeletedAt" IS NULL) AS n
     FROM "Deliverables" d WHERE d."Id"=$2 AND d."UserId"=$1`, [u, id]);
  if (!row) throw notFound();
  if (row.n > 0 && c.req.query("force") !== "1")
    throw new HttpError(409, "SERVICE_IN_USE", `This service is used in ${row.n} package${row.n === 1 ? "" : "s"}.`, { packages: row.n });
  await db.batch([
    { text: `DELETE FROM "PackageItem" WHERE "DeliverableId"=$2 AND "ServicePackageId" IN (SELECT "Id" FROM "Packages" WHERE "UserId"=$1)`, params: [u, id] },
    { text: `DELETE FROM "Deliverables" WHERE "Id"=$2 AND "UserId"=$1`, params: [u, id] },
    auditQuery(u, "DELIVERABLE_DELETED", "Deliverable", id),
  ]);
  return c.body(null, 204);
});

// ---------------- Packages ----------------
const PACKAGES = (extra = "") => `
SELECT to_jsonb(x) AS doc FROM (
  SELECT p."Id", p."Name", p."Description", p."Active", p."CustomPrice", p."DiscountAmount",
    (SELECT d."Currency" FROM "PackageItem" i JOIN "Deliverables" d ON d."Id"=i."DeliverableId" WHERE i."ServicePackageId"=p."Id" ORDER BY i."Position" LIMIT 1) AS "Currency",
    v."Value" AS "IndividualValue", COALESCE(p."CustomPrice", v."Value"-p."DiscountAmount") AS "FinalPrice",
    COALESCE((SELECT jsonb_agg(jsonb_build_object('DeliverableId',i."DeliverableId",'Quantity',i."Quantity",'UnitRate',i."UnitRate",'Name',d."Name",'Platform',d."Platform") ORDER BY i."Position")
      FROM "PackageItem" i JOIN "Deliverables" d ON d."Id"=i."DeliverableId" WHERE i."ServicePackageId"=p."Id"),'[]'::jsonb) AS "Items"
  FROM "Packages" p
  CROSS JOIN LATERAL (SELECT COALESCE(SUM(i."UnitRate"*i."Quantity"),0) AS "Value" FROM "PackageItem" i WHERE i."ServicePackageId"=p."Id") v
  WHERE p."UserId"=$1 AND p."DeletedAt" IS NULL ${extra}
  ORDER BY p."Name") x`;

async function buildPackage(c: Ctx, r: ReturnType<typeof packageSchema.parse>, id: string): Promise<Query[]> {
  const ids = r.items.map(i => i.deliverableId.toLowerCase());
  if (new Set(ids).size !== ids.length) throw validation("A deliverable can only appear once in a package.");
  const found = await c.var.deps.db.query<{ Id: string; DefaultRate: string; Currency: string }>(
    `SELECT "Id","DefaultRate","Currency" FROM "Deliverables" WHERE "Id"=ANY($1::uuid[]) AND "UserId"=$2 AND "DeletedAt" IS NULL AND "Active"`, [ids, c.var.userId]);
  if (found.length !== ids.length) throw new HttpError(404, "NOT_FOUND", "One or more deliverables are unavailable.");
  if (new Set(found.map(f => f.Currency)).size > 1) throw validation("Package currencies must match.");
  const byId = new Map(found.map(f => [f.Id, f]));
  const rows = r.items.map((item, position) => [crypto.randomUUID(), id, item.deliverableId.toLowerCase(), item.quantity, item.unitRate ?? byId.get(item.deliverableId.toLowerCase())!.DefaultRate, position]);
  const value = rows.reduce((n, row) => n + Math.round(Number(row[4]) * 100) * (row[3] as number), 0) / 100;
  if (r.customPrice === null && r.discountAmount > value) throw validation("Package discount cannot exceed individual value.");
  return compact([insertMany("PackageItem", ["Id", "ServicePackageId", "DeliverableId", "Quantity", "UnitRate", "Position"], rows)]);
}

catalog.get("/packages", async c => c.json(doc(await c.var.deps.db.query(PACKAGES(), [c.var.userId]))));

catalog.get("/packages/:id", async c => {
  const pack = one(await c.var.deps.db.query(PACKAGES(`AND p."Id"=$2`), [c.var.userId, uuidParam(c)]));
  if (!pack) throw notFound();
  return c.json(pack);
});

catalog.post("/packages", async c => {
  const r = await body(c, packageSchema), id = crypto.randomUUID();
  await enforceQuota(c, "packages");
  const items = await buildPackage(c, r, id);
  await c.var.deps.db.batch([
    { text: `INSERT INTO "Packages" ("Id","UserId","Name","Description","CustomPrice","DiscountAmount","Active") VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      params: [id, c.var.userId, r.name, r.description, r.customPrice, r.discountAmount, r.active] },
    ...items, auditQuery(c.var.userId, "PACKAGE_CREATED", "ServicePackage", id),
  ]);
  return c.json(one(await c.var.deps.db.query(PACKAGES(`AND p."Id"=$2`), [c.var.userId, id])), 201);
});

catalog.put("/packages/:id", async c => {
  const id = uuidParam(c), r = await body(c, packageSchema);
  const exists = await c.var.deps.db.query(`SELECT 1 FROM "Packages" WHERE "Id"=$2 AND "UserId"=$1 AND "DeletedAt" IS NULL`, [c.var.userId, id]);
  if (!exists.length) throw notFound();
  const items = await buildPackage(c, r, id);
  await c.var.deps.db.batch([
    { text: `UPDATE "Packages" SET "Name"=$3,"Description"=$4,"CustomPrice"=$5,"DiscountAmount"=$6,"Active"=$7,"UpdatedAt"=now() WHERE "Id"=$2 AND "UserId"=$1`,
      params: [c.var.userId, id, r.name, r.description, r.customPrice, r.discountAmount, r.active] },
    { text: `DELETE FROM "PackageItem" WHERE "ServicePackageId"=$1`, params: [id] },
    ...items,
  ]);
  return c.json(one(await c.var.deps.db.query(PACKAGES(`AND p."Id"=$2`), [c.var.userId, id])));
});

catalog.delete("/packages/:id", async c => {
  const id = uuidParam(c);
  const [gone] = await c.var.deps.db.batch([
    { text: `DELETE FROM "Packages" WHERE "Id"=$2 AND "UserId"=$1 RETURNING "Id"`, params: [c.var.userId, id] },
    auditQuery(c.var.userId, "PACKAGE_DELETED", "ServicePackage", id),
  ]);
  if (!gone.length) throw notFound();
  return c.body(null, 204);
});

// ---------------- Social platforms & profiles ----------------
const DEFAULT_PLATFORMS = ["Instagram", "YouTube", "Facebook", "LinkedIn", "X", "TikTok", "Website", "Custom"];
const isDefault = (name: string) => DEFAULT_PLATFORMS.some(d => d.toLowerCase() === name.toLowerCase());
const PLATFORM = `SELECT to_jsonb(s.*) AS doc FROM "SocialPlatforms" s WHERE "Id"=$2 AND "UserId"=$1 AND "DeletedAt" IS NULL`;

catalog.get("/social-platforms", async c => {
  const custom = doc(await c.var.deps.db.query(
    `SELECT to_jsonb(s.*) AS doc FROM "SocialPlatforms" s WHERE "UserId"=$1 AND "DeletedAt" IS NULL ORDER BY "DisplayOrder","Name"`, [c.var.userId]));
  return c.json([
    ...DEFAULT_PLATFORMS.map((name, displayOrder) => ({ id: null, name, active: true, displayOrder, isDefault: true })),
    ...custom.map((p: any) => ({ id: p.id, name: p.name, active: p.active, displayOrder: p.displayOrder, isDefault: false })),
  ]);
});

catalog.post("/social-platforms", async c => {
  const r = await body(c, platformSchema), id = crypto.randomUUID();
  await enforceQuota(c, "platforms");
  if (isDefault(r.name)) throw conflict("This is already a built-in platform.");
  if ((await c.var.deps.db.query(`SELECT 1 FROM "SocialPlatforms" WHERE "UserId"=$1 AND "Name"=$2 AND "DeletedAt" IS NULL`, [c.var.userId, r.name])).length)
    throw conflict("Platform already exists.");
  await c.var.deps.db.query(`INSERT INTO "SocialPlatforms" ("Id","UserId","Name","Active","DisplayOrder") VALUES ($1,$2,$3,$4,$5)`, [id, c.var.userId, r.name, r.active, r.displayOrder]);
  return c.json(one(await c.var.deps.db.query(PLATFORM, [c.var.userId, id])), 201);
});

catalog.put("/social-platforms/:id", async c => {
  const id = uuidParam(c), r = await body(c, platformSchema), db = c.var.deps.db;
  const [existing] = await db.query<{ Name: string }>(`SELECT "Name" FROM "SocialPlatforms" WHERE "Id"=$2 AND "UserId"=$1 AND "DeletedAt" IS NULL`, [c.var.userId, id]);
  if (!existing) throw notFound();
  if (isDefault(r.name) || (await db.query(`SELECT 1 FROM "SocialPlatforms" WHERE "UserId"=$1 AND "Id"<>$2 AND "Name"=$3`, [c.var.userId, id, r.name])).length) throw conflict();
  await db.batch([
    { text: `UPDATE "Deliverables" SET "Platform"=$3 WHERE "UserId"=$1 AND "Platform"=$2`, params: [c.var.userId, existing.Name, r.name] },
    { text: `UPDATE "SocialProfiles" SET "Platform"=$3 WHERE "UserId"=$1 AND "Platform"=$2`, params: [c.var.userId, existing.Name, r.name] },
    { text: `UPDATE "SocialPlatforms" SET "Name"=$3,"Active"=$4,"DisplayOrder"=$5,"UpdatedAt"=now() WHERE "Id"=$2 AND "UserId"=$1`, params: [c.var.userId, id, r.name, r.active, r.displayOrder] },
  ]);
  return c.json(one(await db.query(PLATFORM, [c.var.userId, id])));
});

catalog.delete("/social-platforms/:id", async c => {
  const [gone] = await c.var.deps.db.batch([
    { text: `DELETE FROM "SocialPlatforms" WHERE "Id"=$2 AND "UserId"=$1 RETURNING "Id"`, params: [c.var.userId, uuidParam(c)] },
  ]);
  if (!gone.length) throw notFound();
  return c.body(null, 204);
});

const SOCIAL = `SELECT to_jsonb(s.*) AS doc FROM "SocialProfiles" s WHERE "UserId"=$1 AND "DeletedAt" IS NULL`;

catalog.get("/social-profiles", async c => c.json(doc(await c.var.deps.db.query(SOCIAL + ` ORDER BY "Platform"`, [c.var.userId]))));

catalog.post("/social-profiles", async c => {
  const r = await body(c, socialProfileSchema), db = c.var.deps.db;
  const [existing] = await db.query<{ Id: string }>(`SELECT "Id" FROM "SocialProfiles" WHERE "UserId"=$1 AND "Platform"=$2 AND "DeletedAt" IS NULL`, [c.var.userId, r.platform]);
  const id = existing?.Id ?? crypto.randomUUID();
  if (existing) await db.query(`UPDATE "SocialProfiles" SET "Handle"=$2,"Url"=$3,"UpdatedAt"=now() WHERE "Id"=$1`, [id, r.handle, r.url]);
  else { await enforceQuota(c, "socialProfiles"); await db.query(`INSERT INTO "SocialProfiles" ("Id","UserId","Platform","Handle","Url") VALUES ($1,$2,$3,$4,$5)`, [id, c.var.userId, r.platform, r.handle, r.url]); }
  return c.json(one(await db.query(SOCIAL + ` AND "Id"=$2`, [c.var.userId, id])));
});

catalog.put("/social-profiles/:id", async c => {
  const id = uuidParam(c), r = await body(c, socialProfileSchema), db = c.var.deps.db;
  if (!(await db.query(SOCIAL + ` AND "Id"=$2`, [c.var.userId, id])).length) throw notFound();
  if ((await db.query(`SELECT 1 FROM "SocialProfiles" WHERE "UserId"=$1 AND "Id"<>$2 AND "Platform"=$3 AND "DeletedAt" IS NULL`, [c.var.userId, id, r.platform])).length) throw conflict();
  await db.query(`UPDATE "SocialProfiles" SET "Platform"=$3,"Handle"=$4,"Url"=$5,"UpdatedAt"=now() WHERE "Id"=$2 AND "UserId"=$1`, [c.var.userId, id, r.platform, r.handle, r.url]);
  return c.json(one(await db.query(SOCIAL + ` AND "Id"=$2`, [c.var.userId, id])));
});

catalog.delete("/social-profiles/:id", async c => {
  const [gone] = await c.var.deps.db.batch([
    { text: `DELETE FROM "SocialProfiles" WHERE "Id"=$2 AND "UserId"=$1 RETURNING "Id"`, params: [c.var.userId, uuidParam(c)] },
  ]);
  if (!gone.length) throw notFound();
  return c.body(null, 204);
});
