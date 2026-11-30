using System.Net; using System.Net.Http.Headers; using System.Text; using System.Text.Json; using ClosedXML.Excel;
using QuestPDF.Fluent; using QuestPDF.Helpers; using QuestPDF.Infrastructure;
using QuoteVoice.Api.Domain;
namespace QuoteVoice.Api.Application;
public interface IQuotationDocumentService { Task<byte[]> PdfAsync(Quotation quote, CreatorProfile profile, QuoteTotals totals, CancellationToken ct = default); byte[] Excel(Quotation quote, CreatorProfile profile, QuoteTotals totals); }
public sealed class QuotationDocumentService : IQuotationDocumentService
{
    public Task<byte[]> PdfAsync(Quotation q, CreatorProfile p, QuoteTotals t, CancellationToken ct = default) => Task.FromResult(Document.Create(c => c.Page(page => { page.Size(PageSizes.A4); page.Margin(36); page.DefaultTextStyle(x => x.FontSize(9)); page.Header().Column(col => { col.Item().Text(p.BusinessName ?? p.Name).FontSize(22).SemiBold().FontColor(p.BrandColor); col.Item().Text($"QUOTATION {q.Number}").FontSize(12).Bold(); }); page.Content().Column(col => { col.Spacing(12); col.Item().Row(r => { r.RelativeItem().Text($"Prepared for\n{q.Client?.Company ?? q.Client?.Name ?? "Client"}").SemiBold(); r.RelativeItem().AlignRight().Text($"Issued: {q.IssueDate:dd MMM yyyy}\nValid until: {q.ExpiryDate:dd MMM yyyy}"); }); col.Item().Text(q.CampaignName).FontSize(14).SemiBold(); col.Item().Table(table => { table.ColumnsDefinition(x => { x.RelativeColumn(3); x.ConstantColumn(50); x.ConstantColumn(85); x.ConstantColumn(90); }); table.Header(h => { h.Cell().Element(Header).Text("Deliverable"); h.Cell().Element(Header).Text("Qty"); h.Cell().Element(Header).AlignRight().Text("Rate"); h.Cell().Element(Header).AlignRight().Text("Amount"); }); foreach (var i in q.Items) { table.Cell().Element(Cell).Text($"{i.Platform} · {i.Name}"); table.Cell().Element(Cell).Text(i.Quantity.ToString()); table.Cell().Element(Cell).AlignRight().Text(Money(i.UnitRate, q.Currency)); table.Cell().Element(Cell).AlignRight().Text(Money(i.Quantity * i.UnitRate, q.Currency)); } }); foreach(var package in q.Packages) col.Item().Text($"Package · {package.Name}: {Money(package.FinalPrice, q.Currency)}"); col.Item().AlignRight().Column(x => { x.Item().Text($"Subtotal   {Money(t.Subtotal, q.Currency)}"); x.Item().Text($"Discount   -{Money(t.Discount, q.Currency)}"); x.Item().Text($"Adjustment   {Money(t.Adjustment, q.Currency)}"); x.Item().Text($"Tax ({q.TaxRate:0.##}%)   {Money(t.Tax, q.Currency)}"); x.Item().Text($"TOTAL   {Money(t.Total, q.Currency)}").Bold().FontSize(13).FontColor(p.BrandColor); }); if (!string.IsNullOrWhiteSpace(q.PaymentTerms)) col.Item().Text($"Payment terms\n{q.PaymentTerms}").SemiBold(); if (!string.IsNullOrWhiteSpace(q.Terms)) col.Item().Text($"Terms & conditions\n{q.Terms}"); }); page.Footer().AlignCenter().Text(x => { x.Span("QuoteVoice · "); x.CurrentPageNumber(); x.Span(" / "); x.TotalPages(); }); })).GeneratePdf());
    public byte[] Excel(Quotation q, CreatorProfile p, QuoteTotals t)
    {
        using var wb = new XLWorkbook();
        var summary = wb.AddWorksheet("Quotation Summary");
        summary.Cell("A1").Value = Safe(p.BusinessName ?? p.Name);
        summary.Cell("A2").Value = Safe($"Quotation {q.Number}");
        summary.Cell("A4").Value = "Client"; summary.Cell("B4").Value = Safe(q.Client?.Company ?? q.Client?.Name);
        summary.Cell("A5").Value = "Campaign"; summary.Cell("B5").Value = Safe(q.CampaignName);
        summary.Cell("A6").Value = "Currency"; summary.Cell("B6").Value = q.Currency;
        summary.Cell("A7").Value = "Issued"; summary.Cell("B7").Value = q.IssueDate.ToString("yyyy-MM-dd");
        summary.Cell("A8").Value = "Valid until"; summary.Cell("B8").Value = q.ExpiryDate.ToString("yyyy-MM-dd");
        var items = wb.AddWorksheet("Deliverables");
        string[] headers = ["Platform", "Deliverable", "Quantity", "Rate", "Amount"];
        for (var col=0; col<headers.Length; col++) items.Cell(1,col+1).Value=headers[col];
        var row=2;
        foreach(var item in q.Items) {
            items.Cell(row,1).Value=Safe(item.Platform); items.Cell(row,2).Value=Safe(item.Name);
            items.Cell(row,3).Value=item.Quantity; items.Cell(row,4).Value=item.UnitRate;
            items.Cell(row,5).FormulaA1=$"ROUND(C{row}*D{row},2)"; row++;
        }
        FormatMoney(items.Column(4)); FormatMoney(items.Column(5));
        var packs = wb.AddWorksheet("Packages");
        packs.Cell(1,1).Value="Package"; packs.Cell(1,2).Value="Individual value"; packs.Cell(1,3).Value="Package price";
        row=2;
        foreach(var pack in q.Packages) {
            packs.Cell(row,1).Value=Safe(pack.Name); packs.Cell(row,2).Value=pack.IndividualValue; packs.Cell(row,3).Value=pack.FinalPrice; row++;
        }
        FormatMoney(packs.Column(2)); FormatMoney(packs.Column(3));
        summary.Cell("A10").Value="Subtotal"; summary.Cell("B10").FormulaA1=$"SUM(Deliverables!E2:E{Math.Max(2,q.Items.Count+1)})+SUM(Packages!C2:C{Math.Max(2,q.Packages.Count+1)})";
        summary.Cell("A11").Value="Discount"; summary.Cell("B11").Value=t.Discount;
        summary.Cell("A12").Value="Adjustment"; summary.Cell("B12").Value=t.Adjustment;
        summary.Cell("A13").Value="Tax rate (%)"; summary.Cell("B13").Value=q.TaxRate;
        summary.Cell("A14").Value="Tax"; summary.Cell("B14").FormulaA1="ROUND((B10-B11+B12)*B13/100,2)";
        summary.Cell("A15").Value="Total"; summary.Cell("B15").FormulaA1="ROUND(B10-B11+B12+B14,2)";
        summary.Cell("A17").Value="Server verified total"; summary.Cell("B17").Value=t.Total;
        FormatMoney(summary.Range("B10:B17"));
        var terms=wb.AddWorksheet("Terms & Conditions");
        terms.Cell("A1").Value="Payment terms"; terms.Cell("A2").Value=Safe(q.PaymentTerms);
        terms.Cell("A4").Value="Terms & conditions"; terms.Cell("A5").Value=Safe(q.Terms);
        terms.Cell("A7").Value="Notes"; terms.Cell("A8").Value=Safe(q.Notes);
        foreach(var ws in wb.Worksheets) {
            Style(ws); ws.SheetView.FreezeRows(1);
            ws.Row(1).Style.Fill.BackgroundColor=XLColor.FromHtml(p.BrandColor);
            ws.Row(1).Style.Font.FontColor=XLColor.White; ws.Row(1).Style.Font.Bold=true;
            ws.Columns().Width=22; ws.Column(1).Width=30; ws.Rows().Height=24;
            ws.PageSetup.PaperSize=XLPaperSize.A4Paper; ws.PageSetup.FitToPages(1,0);
            ws.PageSetup.PrintAreas.Add(ws.RangeUsed()!.RangeAddress.ToString());
        }
        summary.Column(2).Width=45; summary.Range("A15:B15").Style.Font.Bold=true;
        terms.Column(1).Width=90; terms.Column(1).Style.Alignment.WrapText=true; terms.Rows().AdjustToContents();
        using var stream = new MemoryStream(); wb.SaveAs(stream); return stream.ToArray();
    }
    private static string Safe(string? value) => string.IsNullOrEmpty(value) ? string.Empty : (value[0] is '=' or '+' or '-' or '@' ? "'" + value : value);
    private static string Money(decimal v, string c) => $"{c} {v:N2}"; private static IContainer Header(IContainer x) => x.Background(Colors.Grey.Lighten2).Padding(5).DefaultTextStyle(y => y.SemiBold()); private static IContainer Cell(IContainer x) => x.BorderBottom(1).BorderColor(Colors.Grey.Lighten2).PaddingVertical(4); private static void FormatMoney(IXLRange r) => r.Style.NumberFormat.Format = "#,##0.00"; private static void FormatMoney(IXLColumn c) => c.Style.NumberFormat.Format = "#,##0.00"; private static void Style(IXLWorksheet ws) { ws.Columns().AdjustToContents(); ws.Rows().AdjustToContents(); ws.PageSetup.PageOrientation = XLPageOrientation.Portrait; }
}

public interface IEmailService { Task<string> SendAsync(string recipient, string subject, string message, IReadOnlyList<(string Name, byte[] Bytes, string ContentType)> attachments, string idempotencyKey, CancellationToken ct); }
public sealed class ResendOptions { public string ApiKey { get; init; } = string.Empty; public string From { get; init; } = string.Empty; public string? ReplyTo { get; init; } }
public sealed class ResendEmailService(HttpClient client, IConfiguration config, ILogger<ResendEmailService> log) : IEmailService
{
    public async Task<string> SendAsync(string recipient, string subject, string message, IReadOnlyList<(string Name, byte[] Bytes, string ContentType)> attachments, string idempotencyKey, CancellationToken ct)
    {
        var apiKey = config["Resend:ApiKey"]; var from = config["Resend:From"];
        if (string.IsNullOrWhiteSpace(apiKey) || string.IsNullOrWhiteSpace(from)) throw new InvalidOperationException("Resend is not configured. Set Resend__ApiKey and Resend__From.");
        if (attachments.Sum(x => x.Bytes.LongLength) > 30_000_000) throw new ArgumentException("Attachments exceed the permitted email size.");
        var payload = new { from, to = new[] { recipient }, subject, text = message, html = $"<div style=\"font-family:Arial,sans-serif;white-space:pre-wrap\">{WebUtility.HtmlEncode(message)}</div>", reply_to = config["Resend:ReplyTo"], attachments = attachments.Select(x => new { filename = x.Name, content = Convert.ToBase64String(x.Bytes) }) };
        using var request = new HttpRequestMessage(HttpMethod.Post, "emails") { Content = new StringContent(JsonSerializer.Serialize(payload, JsonOptions), Encoding.UTF8, "application/json") };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey); request.Headers.Add("Idempotency-Key", idempotencyKey);
        using var response = await client.SendAsync(request, ct); var body = await response.Content.ReadAsStringAsync(ct);
        if (!response.IsSuccessStatusCode) { log.LogWarning("Resend rejected quotation email. StatusCode={StatusCode}", (int)response.StatusCode); throw new InvalidOperationException("The email provider rejected the message."); }
        var provider = JsonSerializer.Deserialize<ResendResponse>(body, JsonOptions) ?? throw new InvalidOperationException("Resend returned an invalid response.");
        return provider.Id ?? throw new InvalidOperationException("Resend did not return a message identifier.");
    }
    private sealed record ResendResponse(string? Id);
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull };
}
