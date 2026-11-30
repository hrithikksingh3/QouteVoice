using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using QuoteVoice.Api.Domain;

namespace QuoteVoice.Api.Application;

/// <summary>A restrained, print-first quotation with a single financial hierarchy and safe flowing content.</summary>
public sealed class AgencyQuotationDocumentService(IFileStorage files) : IQuotationDocumentService
{
    private const string Paper = "F3F6F7";
    private const string Ink = "20232B";
    private const string Muted = "626A73";

    public async Task<byte[]> PdfAsync(Quotation quote, CreatorProfile profile, QuoteTotals totals, CancellationToken ct = default)
    {
        var creatorLogo = await files.ReadImageAsync(profile.LogoUrl, ct);
        var clientLogo = await files.ReadImageAsync(quote.Client?.LogoUrl, ct);
        var brand = Brand(profile.BrandColor);

        return Document.Create(document => document.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.MarginVertical(34);
            page.MarginHorizontal(36);
            page.DefaultTextStyle(style => style.FontFamily("Arial").FontSize(9).FontColor(Ink));
            page.Header().Element(c => Header(c, quote, profile, creatorLogo, brand));
            page.Content().PaddingTop(22).Column(column =>
            {
                column.Spacing(18);
                column.Item().Element(c => Campaign(c, quote, brand));
                column.Item().Row(row =>
                {
                    row.RelativeItem().Element(c => PartyCard(c, "QUOTATION BY", profile.BusinessName ?? profile.Name, profile.Name, null, profile.Address, profile.TaxIdentifier, creatorLogo));
                    row.ConstantItem(18);
                    row.RelativeItem().Element(c => PartyCard(c, "QUOTATION TO", quote.Client?.Company ?? quote.Client?.Name ?? "Client", quote.Client?.Name, quote.Client?.Email, quote.Client?.Address, quote.Client?.TaxInformation, clientLogo));
                });
                column.Item().Element(c => ScopeOfWork(c, quote, brand));
                column.Item().PaddingTop(2).Row(row =>
                {
                    row.RelativeItem(6).Element(c => Terms(c, quote, profile, brand));
                    row.ConstantItem(30);
                    row.RelativeItem(5).Element(c => Summary(c, quote, totals, brand));
                });
            });
            page.Footer().PaddingTop(18).Element(c => Footer(c, profile, quote));
        })).GeneratePdf();
    }

    public byte[] Excel(Quotation quote, CreatorProfile profile, QuoteTotals totals) => new QuotationDocumentService().Excel(quote, profile, totals);

    private static void Header(IContainer container, Quotation quote, CreatorProfile profile, byte[]? logo, string brand)
    {
        container.Row(row =>
        {
            row.RelativeItem(3).Column(left =>
            {
                left.Item().Text("Quotation").FontSize(25).Bold().FontColor(brand);
                left.Item().PaddingTop(15).Element(c => Metadata(c, "Quotation #", quote.Number));
                left.Item().PaddingTop(5).Element(c => Metadata(c, "Quotation date", quote.IssueDate.ToString("dd MMM yyyy").ToUpperInvariant()));
                left.Item().PaddingTop(5).Element(c => Metadata(c, "Valid until", quote.ExpiryDate.ToString("dd MMM yyyy").ToUpperInvariant()));
            });
            row.RelativeItem(2).AlignRight().AlignTop().Element(c => CreatorMark(c, logo, profile.BusinessName ?? profile.Name, brand));
        });
    }

    private static void Metadata(IContainer container, string label, string value) => container.Row(row =>
    {
        row.ConstantItem(112).Text(label).FontSize(9).FontColor(Muted);
        row.RelativeItem().Text(Clip(value, 100)).FontSize(9).SemiBold();
    });

    private static void CreatorMark(IContainer container, byte[]? logo, string name, string brand)
    {
        if (logo is { Length: > 0 }) { container.Height(68).Image(logo).FitArea(); return; }
        container.AlignRight().Column(c =>
        {
            c.Item().Text(Clip(name, 65)).FontSize(21).Bold().FontColor(Ink);
            c.Item().AlignRight().PaddingTop(2).Text("CREATIVE STUDIO").FontSize(7).LetterSpacing(0.35f).SemiBold().FontColor(brand);
        });
    }

    private static void Campaign(IContainer container, Quotation quote, string brand)
    {
        container.BorderLeft(3).BorderColor(brand).PaddingLeft(11).Column(c =>
        {
            c.Item().Text("PROJECT / CAMPAIGN").FontSize(7).LetterSpacing(0.35f).SemiBold().FontColor(Muted);
            c.Item().PaddingTop(3).Text(Clip(quote.CampaignName, 180)).FontSize(13).Bold().FontColor(Ink);
        });
    }

    private static void PartyCard(IContainer container, string heading, string primary, string? contact, string? email, string? address, string? tax, byte[]? logo)
    {
        var hasDetail = !string.IsNullOrWhiteSpace(email) || !string.IsNullOrWhiteSpace(address) || !string.IsNullOrWhiteSpace(tax);
        container.MinHeight(hasDetail ? 112 : 82).Background(Paper).Padding(15).Row(row =>
        {
            row.RelativeItem().Column(c =>
            {
                c.Item().Text(heading).FontSize(7).LetterSpacing(0.35f).SemiBold().FontColor(Muted);
                c.Item().PaddingTop(10).Element(x => PartyLine(x, "Name", primary, true));
                if (!string.IsNullOrWhiteSpace(contact) && !string.Equals(primary, contact, StringComparison.Ordinal)) c.Item().PaddingTop(5).Element(x => PartyLine(x, "Contact", contact));
                if (!string.IsNullOrWhiteSpace(email)) c.Item().PaddingTop(5).Element(x => PartyLine(x, "Email", email));
                if (!string.IsNullOrWhiteSpace(address)) c.Item().PaddingTop(5).Element(x => PartyLine(x, "Address", address));
                if (!string.IsNullOrWhiteSpace(tax)) c.Item().PaddingTop(5).Element(x => PartyLine(x, "Tax ID", tax));
            });
            if (logo is { Length: > 0 }) row.ConstantItem(64).Height(52).AlignRight().Image(logo).FitArea();
        });
    }

    private static void PartyLine(IContainer container, string label, string? value, bool strong = false) => container.Row(row =>
    {
        row.ConstantItem(55).Text(label).FontSize(8).FontColor(Muted);
        if (strong) row.RelativeItem().Text(Clip(value, 260)).FontSize(10).SemiBold().LineHeight(1.35f);
        else row.RelativeItem().Text(Clip(value, 260)).FontSize(8.5f).LineHeight(1.35f);
    });

    private static void ScopeOfWork(IContainer container, Quotation quote, string brand)
    {
        container.Column(section =>
        {
            section.Item().Text("SCOPE OF WORK").FontSize(8).LetterSpacing(0.45f).SemiBold().FontColor(brand);
            section.Item().PaddingTop(9).Table(table =>
            {
                table.ColumnsDefinition(c => { c.ConstantColumn(32); c.RelativeColumn(5); c.ConstantColumn(48); c.ConstantColumn(92); c.ConstantColumn(105); });
                table.Header(header =>
                {
                    header.Cell().Element(c => HeaderCell(c, brand)).Text("#");
                    header.Cell().Element(c => HeaderCell(c, brand)).Text("ITEM / DESCRIPTION");
                    header.Cell().Element(c => HeaderCell(c, brand)).AlignCenter().Text("QTY.");
                    header.Cell().Element(c => HeaderCell(c, brand)).AlignRight().Text("RATE");
                    header.Cell().Element(c => HeaderCell(c, brand)).AlignRight().Text("AMOUNT");
                });

                var index = 1;
                foreach (var item in quote.Items)
                {
                    var shaded = index % 2 == 0;
                    table.Cell().Element(c => BodyCell(c, shaded)).Text(index.ToString());
                    table.Cell().Element(c => BodyCell(c, shaded)).Column(x =>
                    {
                        x.Item().Text(Clip(item.Name, 180)).FontSize(9).SemiBold();
                        x.Item().PaddingTop(2).Text(Clip(item.Platform, 70).ToUpperInvariant()).FontSize(6.8f).LetterSpacing(0.25f).SemiBold().FontColor(brand);
                        if (!string.IsNullOrWhiteSpace(item.Description)) x.Item().PaddingTop(3).Text(Clip(item.Description, 430)).FontSize(7.5f).LineHeight(1.35f).FontColor(Muted);
                    });
                    table.Cell().Element(c => BodyCell(c, shaded)).AlignCenter().Text(item.Quantity.ToString());
                    table.Cell().Element(c => BodyCell(c, shaded)).AlignRight().Text(Money(item.UnitRate, quote.Currency));
                    table.Cell().Element(c => BodyCell(c, shaded)).AlignRight().Text(Money(item.Quantity * item.UnitRate, quote.Currency)).SemiBold();
                    index++;
                }

                foreach (var package in quote.Packages)
                {
                    var shaded = index % 2 == 0;
                    table.Cell().Element(c => BodyCell(c, shaded)).Text(index.ToString());
                    table.Cell().Element(c => BodyCell(c, shaded)).Column(x =>
                    {
                        x.Item().Text(Clip(package.Name, 180)).FontSize(9).SemiBold();
                        x.Item().PaddingTop(2).Text("PACKAGE").FontSize(6.8f).LetterSpacing(0.25f).SemiBold().FontColor(brand);
                        if (!string.IsNullOrWhiteSpace(package.Description)) x.Item().PaddingTop(3).Text(Clip(package.Description, 430)).FontSize(7.5f).LineHeight(1.35f).FontColor(Muted);
                    });
                    table.Cell().Element(c => BodyCell(c, shaded)).AlignCenter().Text("1");
                    table.Cell().Element(c => BodyCell(c, shaded)).AlignRight().Text(Money(package.FinalPrice, quote.Currency));
                    table.Cell().Element(c => BodyCell(c, shaded)).AlignRight().Text(Money(package.FinalPrice, quote.Currency)).SemiBold();
                    index++;
                }
            });
        });
    }

    private static void Terms(IContainer container, Quotation quote, CreatorProfile profile, string brand)
    {
        container.Column(c =>
        {
            c.Item().Text("Terms and Conditions").FontSize(12).Bold().FontColor(brand);
            c.Item().PaddingTop(8).Text(Paragraph(quote.Terms, "No additional terms were provided.")).FontSize(8.5f).LineHeight(1.55f).FontColor(Muted);
            c.Item().PaddingTop(17).Text("Payment terms").FontSize(11).Bold().FontColor(brand);
            c.Item().PaddingTop(7).Text(Paragraph(quote.PaymentTerms, "Payment terms will be agreed with the client.")).FontSize(8.5f).LineHeight(1.55f).FontColor(Muted);
            if (!string.IsNullOrWhiteSpace(quote.Notes))
            {
                c.Item().PaddingTop(17).Text("Additional notes").FontSize(11).Bold().FontColor(brand);
                c.Item().PaddingTop(7).Text(Paragraph(quote.Notes, string.Empty)).FontSize(8.5f).LineHeight(1.55f).FontColor(Muted);
            }
            var contact = profile.EmailOrFallback();
            if (!string.IsNullOrWhiteSpace(contact)) c.Item().PaddingTop(22).Text($"For any enquiries, contact {Clip(contact, 180)}").FontSize(8.5f).SemiBold();
        });
    }

    private static void Summary(IContainer container, Quotation quote, QuoteTotals totals, string brand)
    {
        container.Column(c =>
        {
            c.Item().Element(x => SummaryLine(x, "Sub total", Money(totals.Subtotal, quote.Currency)));
            if (totals.Discount != 0) c.Item().PaddingTop(10).Element(x => SummaryLine(x, "Discount", "- " + Money(totals.Discount, quote.Currency), "169B45"));
            if (totals.Adjustment != 0) c.Item().PaddingTop(10).Element(x => SummaryLine(x, "Adjustment", Money(totals.Adjustment, quote.Currency)));
            if (totals.Tax != 0) c.Item().PaddingTop(10).Element(x => SummaryLine(x, $"Tax ({quote.TaxRate:0.##}%)", Money(totals.Tax, quote.Currency)));
            c.Item().PaddingTop(15).LineHorizontal(1).LineColor(Colors.Grey.Lighten2);
            c.Item().PaddingTop(12).Row(row => { row.RelativeItem().Text("Total").FontSize(16); row.AutoItem().Text(Money(totals.Total, quote.Currency)).FontSize(17).Bold(); });
            c.Item().PaddingTop(18).Text("Amount payable in words").FontSize(8).FontColor(Muted);
            c.Item().PaddingTop(4).Text(AmountInWords(totals.Total, quote.Currency)).FontSize(9.5f).LineHeight(1.35f);
            c.Item().PaddingTop(12).Text("Thank you for considering this quotation.").FontSize(8.5f).FontColor(Muted);
            c.Item().PaddingTop(25).AlignRight().Column(sign =>
            {
                sign.Item().Width(122).AlignRight().LineHorizontal(1).LineColor(Colors.Grey.Lighten1);
                sign.Item().PaddingTop(5).AlignRight().Text("Authorised representative").FontSize(7.5f).FontColor(Muted);
            });
        });
    }

    private static void SummaryLine(IContainer container, string label, string value, string? color = null) => container.Row(row =>
    {
        row.RelativeItem().Text(label).FontSize(10).FontColor(color ?? Ink);
        row.AutoItem().Text(value).FontSize(10).SemiBold().FontColor(color ?? Ink);
    });
    private static IContainer HeaderCell(IContainer c, string brand) => c.Background(brand).PaddingVertical(11).PaddingHorizontal(10).DefaultTextStyle(x => x.FontSize(8).FontColor(Colors.White).SemiBold());
    private static IContainer BodyCell(IContainer c, bool shaded) => c.Background(shaded ? Paper : Colors.White).PaddingVertical(10).PaddingHorizontal(10);
    private static void Footer(IContainer c, CreatorProfile p, Quotation q) => c.BorderTop(1).BorderColor(Colors.Grey.Lighten2).PaddingTop(9).Row(row =>
    {
        row.RelativeItem().Text($"{Clip(p.BusinessName ?? p.Name, 70)}  |  {q.Number}").FontSize(7).FontColor(Muted);
        row.AutoItem().Text(t => { t.Span("Page ").FontSize(7); t.CurrentPageNumber(); t.Span(" of ").FontSize(7); t.TotalPages(); });
    });
    private static string Money(decimal value, string currency) => $"{currency} {value:N2}";
    private static string AmountInWords(decimal value, string currency)
    {
        var whole = (long)decimal.Truncate(decimal.Max(0, value));
        var cents = (int)((decimal.Max(0, value) - whole) * 100m);
        return $"{NumberWords(whole)} {currency}{(cents > 0 ? $" and {cents:00}/100" : string.Empty)} only";
    }
    private static string NumberWords(long value)
    {
        if (value == 0) return "Zero";
        var units = new[] { "", "Thousand", "Million", "Billion", "Trillion" };
        var groups = new List<string>(); var position = 0;
        while (value > 0)
        {
            var group = (int)(value % 1000);
            if (group > 0) groups.Add(ThreeDigits(group) + (position == 0 ? string.Empty : " " + units[position]));
            value /= 1000; position++;
        }
        groups.Reverse(); return string.Join(" ", groups);
    }
    private static string ThreeDigits(int value)
    {
        var ones = new[] { "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen" };
        var tens = new[] { "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety" };
        var parts = new List<string>();
        if (value >= 100) { parts.Add(ones[value / 100] + " Hundred"); value %= 100; }
        if (value >= 20) { parts.Add(tens[value / 10] + (value % 10 > 0 ? " " + ones[value % 10] : string.Empty)); }
        else if (value > 0) parts.Add(ones[value]);
        return string.Join(" ", parts);
    }
    private static string Paragraph(string? text, string fallback) => Clip(string.IsNullOrWhiteSpace(text) ? fallback : text, 9000);
    private static string Brand(string? value) => System.Text.RegularExpressions.Regex.IsMatch(value ?? string.Empty, "^#[0-9A-Fa-f]{6}$") ? value![1..].ToUpperInvariant() : "6D28D9";
    private static string Clip(string? text, int max) { var clean = (text ?? string.Empty).Replace('\0', ' ').Trim(); return clean.Length <= max ? clean : clean[..max] + "..."; }

}

internal static class ProfileDocumentExtensions
{
    internal static string? EmailOrFallback(this CreatorProfile profile) => !string.IsNullOrWhiteSpace(profile.Website) ? profile.Website : profile.Phone;
}
