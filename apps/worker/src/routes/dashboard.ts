import { Hono } from "hono";
import { type AppEnv } from "../http";
import { camelDeep, withStatusName } from "../db";
import { toCents, totalsFromSubtotals } from "../money";

export const dashboard = new Hono<AppEnv>();

dashboard.get("/", async c => {
  const userId = c.var.userId, db = c.var.deps.db;
  const [quoteRows, clients, packages] = await db.batch([
    { text: `SELECT to_jsonb(x) AS doc FROM (
        SELECT q."Id", q."Number", q."CampaignName", q."Status", q."IssueDate", q."ExpiryDate", q."Currency", COALESCE(c."Company", c."Name") AS "Client",
          q."DiscountAmount", q."TaxRate", q."AdjustmentAmount",
          (SELECT COALESCE(SUM(i."Quantity"*i."UnitRate"),0) FROM "QuotationItem" i WHERE i."QuotationId"=q."Id") AS "ItemsSubtotal",
          (SELECT COALESCE(SUM(p."FinalPrice"),0) FROM "QuotationPackage" p WHERE p."QuotationId"=q."Id") AS "PackagesSubtotal"
        FROM "Quotations" q JOIN "Clients" c ON c."Id"=q."ClientId" WHERE q."UserId"=$1 AND q."DeletedAt" IS NULL ORDER BY q."CreatedAt" DESC) x`, params: [userId] },
    { text: `SELECT to_jsonb(x) AS doc FROM (SELECT "Id","Name","Company","Email" FROM "Clients" WHERE "UserId"=$1 AND "DeletedAt" IS NULL ORDER BY "CreatedAt" DESC LIMIT 5) x`, params: [userId] },
    { text: `SELECT to_jsonb(x) AS doc FROM (SELECT "Id","Name","Description","CustomPrice","DiscountAmount" FROM "Packages" WHERE "UserId"=$1 AND "DeletedAt" IS NULL AND "Active" ORDER BY "Name" LIMIT 5) x`, params: [userId] },
  ]);

  let quotedValue = 0n;
  const quotes = quoteRows.map(r => {
    const q = withStatusName(camelDeep(r.doc));
    let total = 0;
    try {
      const t = totalsFromSubtotals(toCents(q.itemsSubtotal), toCents(q.packagesSubtotal), toCents(q.discountAmount), toCents(q.taxRate), toCents(q.adjustmentAmount));
      total = t.total; quotedValue += toCents(t.total);
    } catch { /* legacy row that no longer satisfies pricing rules: excluded from totals */ }
    return { id: q.id, number: q.number, campaignName: q.campaignName, status: q.status, issueDate: q.issueDate, expiryDate: q.expiryDate, currency: q.currency, client: q.client, total };
  });
  const count = (s: string) => quotes.filter(q => q.status === s).length;
  return c.json({
    metrics: { totalQuotations: quotes.length, drafts: count("Draft"), sent: count("Sent"), accepted: count("Accepted"), quotedValue: Number(quotedValue) / 100 },
    recentQuotations: quotes.slice(0, 8),
    recentClients: clients.map(r => camelDeep(r.doc)),
    packages: packages.map(r => camelDeep(r.doc)),
  });
});
