using System.Net.Http.Headers;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using QuoteVoice.Api.Domain;

namespace QuoteVoice.Api.Application;

/// <summary>A branded, paginated quotation document that degrades safely when images are unavailable.</summary>
public sealed class PremiumQuotationDocumentService(IFileStorage files) : IQuotationDocumentService
{
    public async Task<byte[]> PdfAsync(Quotation quote, CreatorProfile profile, QuoteTotals totals, CancellationToken ct = default)
    {
        var creatorLogo = await files.ReadImageAsync(profile.LogoUrl, ct);
        var clientLogo = await files.ReadImageAsync(quote.Client?.LogoUrl, ct);
        return Document.Create(document => document.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.MarginVertical(34);
            page.MarginHorizontal(42);
            page.DefaultTextStyle(style => style.FontFamily("Arial").FontSize(9).FontColor(Colors.Grey.Darken4));
            page.Header().Element(container => Header(container, quote, profile, creatorLogo));
            page.Content().PaddingTop(22).Column(column =>
            {
                column.Spacing(18);
                column.Item().Element(container => ClientAndCampaign(container, quote, clientLogo, profile.BrandColor));
                column.Item().Element(container => Deliverables(container, quote, profile.BrandColor));
                if (quote.Packages.Count > 0) column.Item().Element(container => Packages(container, quote, profile.BrandColor));
                column.Item().AlignRight().Width(270).Element(container => Totals(container, quote, totals, profile.BrandColor));
                if (!string.IsNullOrWhiteSpace(quote.PaymentTerms) || !string.IsNullOrWhiteSpace(quote.Terms) || !string.IsNullOrWhiteSpace(quote.Notes))
                    column.Item().Element(container => CommercialTerms(container, quote, profile.BrandColor));
            });
            page.Footer().PaddingTop(18).Element(container => Footer(container, quote, profile));
        })).GeneratePdf();
    }

    public byte[] Excel(Quotation quote, CreatorProfile profile, QuoteTotals totals) => new QuotationDocumentService().Excel(quote, profile, totals);

    private static void Header(IContainer container, Quotation quote, CreatorProfile profile, byte[]? logo)
    {
        container.Column(column =>
        {
            column.Item().Height(5).Background(profile.BrandColor);
            column.Item().PaddingTop(17).Row(row =>
            {
                row.RelativeItem().Row(left =>
                {
                    left.ConstantItem(78).Height(48).Element(container => Logo(container, logo, profile.BrandColor, profile.BusinessName ?? profile.Name));
                    left.RelativeItem().PaddingLeft(12).Column(text =>
                    {
                        text.Item().Text(profile.BusinessName ?? profile.Name).FontSize(18).Bold().FontColor(Colors.Grey.Darken4);
                        text.Item().PaddingTop(3).Text("CREATOR QUOTATION").FontSize(7).LetterSpacing(1.4f).FontColor(profile.BrandColor).SemiBold();
                    });
                });
                row.ConstantItem(190).AlignRight().Column(meta =>
                {
                    meta.Item().Text("QUOTATION").FontSize(8).LetterSpacing(1.2f).FontColor(Colors.Grey.Darken1);
                    meta.Item().PaddingTop(2).Text(quote.Number).FontSize(13).Bold().FontColor(profile.BrandColor);
                    meta.Item().PaddingTop(5).Text($"Issued {quote.IssueDate:dd MMM yyyy}").FontSize(8);
                    meta.Item().Text($"Valid until {quote.ExpiryDate:dd MMM yyyy}").FontSize(8);
                });
            });
        });
    }

    private static void ClientAndCampaign(IContainer container, Quotation quote, byte[]? clientLogo, string brand)
    {
        container.Border(1).BorderColor(Colors.Grey.Lighten2).Background(Colors.Grey.Lighten5).Padding(16).Row(row =>
        {
            row.RelativeItem(3).Column(client =>
            {
                client.Item().Text("PREPARED FOR").FontSize(7).LetterSpacing(1.1f).FontColor(Colors.Grey.Darken1).SemiBold();
                client.Item().PaddingTop(5).Text(Trim(quote.Client?.Company ?? quote.Client?.Name ?? "Client", 120)).FontSize(14).Bold();
                if (!string.IsNullOrWhiteSpace(quote.Client?.Name) && quote.Client?.Company is not null)
                    client.Item().Text(Trim(quote.Client.Name, 100)).FontSize(9).FontColor(Colors.Grey.Darken1);
                if (!string.IsNullOrWhiteSpace(quote.Client?.Email)) client.Item().PaddingTop(4).Text(Trim(quote.Client.Email, 150)).FontSize(8).FontColor(Colors.Grey.Darken1);
            });
            row.ConstantItem(90).Height(54).AlignRight().Element(c => Logo(c, clientLogo, brand, quote.Client?.Company ?? quote.Client?.Name ?? "Client"));
            row.ConstantItem(18);
            row.RelativeItem(4).PaddingLeft(4).BorderLeft(2).BorderColor(brand).PaddingLeft(14).Column(campaign =>
            {
                campaign.Item().Text("CAMPAIGN").FontSize(7).LetterSpacing(1.1f).FontColor(brand).SemiBold();
                campaign.Item().PaddingTop(5).Text(Trim(quote.CampaignName, 180)).FontSize(15).Bold().FontColor(Colors.Grey.Darken4);
                campaign.Item().PaddingTop(5).Text("Scope and commercial terms outlined below.").FontSize(8).FontColor(Colors.Grey.Darken1);
            });
        });
    }

    private static void Deliverables(IContainer container, Quotation quote, string brand)
    {
        container.Column(column =>
        {
            column.Item().Text("SCOPE OF WORK").FontSize(8).LetterSpacing(1.3f).SemiBold().FontColor(brand);
            column.Item().PaddingTop(8).Table(table =>
            {
                table.ColumnsDefinition(columns => { columns.RelativeColumn(4); columns.ConstantColumn(52); columns.ConstantColumn(88); columns.ConstantColumn(96); });
                table.Header(header =>
                {
                    header.Cell().Element(HeaderCell).Text("DELIVERABLE");
                    header.Cell().Element(HeaderCell).AlignCenter().Text("QTY");
                    header.Cell().Element(HeaderCell).AlignRight().Text("RATE");
                    header.Cell().Element(HeaderCell).AlignRight().Text("AMOUNT");
                });
                foreach (var item in quote.Items)
                {
                    table.Cell().Element(BodyCell).Column(c => { c.Item().Text(Trim(item.Name, 160)).SemiBold(); c.Item().PaddingTop(2).Text(Trim(item.Platform, 70).ToUpperInvariant()).FontSize(7).LetterSpacing(.7f).FontColor(brand); });
                    table.Cell().Element(BodyCell).AlignCenter().Text(item.Quantity.ToString());
                    table.Cell().Element(BodyCell).AlignRight().Text(Money(item.UnitRate, quote.Currency));
                    table.Cell().Element(BodyCell).AlignRight().Text(Money(item.Quantity * item.UnitRate, quote.Currency)).SemiBold();
                }
            });
        });
    }

    private static void Packages(IContainer container, Quotation quote, string brand)
    {
        container.Column(column =>
        {
            column.Item().Text("PACKAGE OPTIONS").FontSize(8).LetterSpacing(1.3f).SemiBold().FontColor(brand);
            foreach (var package in quote.Packages)
            {
                column.Item().PaddingTop(7).Border(1).BorderColor(Colors.Grey.Lighten2).Padding(11).Row(row =>
                {
                    row.RelativeItem().Column(c => { c.Item().Text(Trim(package.Name, 140)).Bold(); if (!string.IsNullOrWhiteSpace(package.Description)) c.Item().PaddingTop(3).Text(Trim(package.Description, 500)).FontSize(8).FontColor(Colors.Grey.Darken1); });
                    row.ConstantItem(130).AlignRight().Column(c => { c.Item().Text("PACKAGE PRICE").FontSize(7).LetterSpacing(.8f).FontColor(Colors.Grey.Darken1); c.Item().PaddingTop(2).Text(Money(package.FinalPrice, quote.Currency)).FontSize(12).Bold().FontColor(brand); if (package.IndividualValue > package.FinalPrice) c.Item().Text($"Value {Money(package.IndividualValue, quote.Currency)}").FontSize(7).FontColor(Colors.Grey.Darken1); });
                });
            }
        });
    }

    private static void Totals(IContainer container, Quotation quote, QuoteTotals totals, string brand)
    {
        container.Background(Colors.Grey.Lighten5).Border(1).BorderColor(Colors.Grey.Lighten2).Padding(14).Column(c =>
        {
            c.Item().Text("INVESTMENT SUMMARY").FontSize(7).LetterSpacing(1.1f).SemiBold().FontColor(Colors.Grey.Darken1);
            c.Item().PaddingTop(9).Element(x => TotalLine(x, "Subtotal", Money(totals.Subtotal, quote.Currency)));
            if (totals.Discount != 0) c.Item().Element(x => TotalLine(x, "Discount", "-" + Money(totals.Discount, quote.Currency)));
            if (totals.Adjustment != 0) c.Item().Element(x => TotalLine(x, "Adjustment", Money(totals.Adjustment, quote.Currency)));
            if (totals.Tax != 0) c.Item().Element(x => TotalLine(x, $"Tax ({quote.TaxRate:0.##}%)", Money(totals.Tax, quote.Currency)));
            c.Item().PaddingVertical(8).LineHorizontal(1).LineColor(Colors.Grey.Lighten2);
            c.Item().Row(row => { row.RelativeItem().Text("TOTAL").Bold().FontSize(12).FontColor(brand); row.AutoItem().Text(Money(totals.Total, quote.Currency)).Bold().FontSize(15).FontColor(brand); });
        });
    }

    private static void CommercialTerms(IContainer container, Quotation quote, string brand)
    {
        container.PaddingTop(3).Row(row =>
        {
            row.RelativeItem().BorderTop(2).BorderColor(brand).PaddingTop(10).Column(c =>
            {
                c.Item().Text("PAYMENT TERMS").FontSize(8).LetterSpacing(1.1f).SemiBold().FontColor(brand);
                c.Item().PaddingTop(5).Text(Trim(quote.PaymentTerms, 3500)).FontSize(8).LineHeight(1.45f);
                if (!string.IsNullOrWhiteSpace(quote.Notes)) { c.Item().PaddingTop(12).Text("NOTES").FontSize(8).LetterSpacing(1.1f).SemiBold().FontColor(brand); c.Item().PaddingTop(5).Text(Trim(quote.Notes, 3500)).FontSize(8).LineHeight(1.45f); }
            });
            row.ConstantItem(24);
            row.RelativeItem().BorderTop(2).BorderColor(brand).PaddingTop(10).Column(c =>
            {
                c.Item().Text("TERMS & CONDITIONS").FontSize(8).LetterSpacing(1.1f).SemiBold().FontColor(brand);
                c.Item().PaddingTop(5).Text(Trim(quote.Terms, 9000)).FontSize(8).LineHeight(1.45f);
            });
        });
    }

    private static void Footer(IContainer container, Quotation quote, CreatorProfile profile) => container.BorderTop(1).BorderColor(Colors.Grey.Lighten2).PaddingTop(9).Row(row =>
    {
        row.RelativeItem().Text($"{profile.BusinessName ?? profile.Name}  |  {quote.Number}").FontSize(7).FontColor(Colors.Grey.Darken1);
        row.AutoItem().Text(text => { text.Span("Page ").FontSize(7).FontColor(Colors.Grey.Darken1); text.CurrentPageNumber(); text.Span(" of ").FontSize(7).FontColor(Colors.Grey.Darken1); text.TotalPages(); });
    });

    private static void Logo(IContainer container, byte[]? image, string brand, string fallback)
    {
        if (image is { Length: > 0 }) container.Image(image).FitArea();
        else container.Background(Colors.Grey.Lighten3).AlignCenter().AlignMiddle().Text(Initials(fallback)).FontSize(15).Bold().FontColor(brand);
    }
    private static void TotalLine(IContainer container, string label, string value) => container.Row(row => { row.RelativeItem().Text(label).FontSize(8).FontColor(Colors.Grey.Darken1); row.AutoItem().Text(value).FontSize(8).SemiBold(); });
    private static IContainer HeaderCell(IContainer container) => container.Background(Colors.Grey.Lighten3).PaddingVertical(8).PaddingHorizontal(8).DefaultTextStyle(x => x.FontSize(7).SemiBold().FontColor(Colors.Grey.Darken3));
    private static IContainer BodyCell(IContainer container) => container.BorderBottom(1).BorderColor(Colors.Grey.Lighten2).PaddingVertical(9).PaddingHorizontal(8);
    private static string Money(decimal value, string currency) => $"{currency} {value:N2}";
    private static string Trim(string? text, int maximum) => string.IsNullOrWhiteSpace(text) ? "Not specified" : text.Trim().Replace('\0', ' ')[..Math.Min(maximum, text.Trim().Length)];
    private static string Initials(string text)
    {
        var initials = string.Concat(text.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Select(word => word.FirstOrDefault(char.IsLetterOrDigit))
            .Where(character => character != default)
            .Take(2)
            .Select(char.ToUpperInvariant));
        return string.IsNullOrEmpty(initials) ? "QV" : initials;
    }

}
