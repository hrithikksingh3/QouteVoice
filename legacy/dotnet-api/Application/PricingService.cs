using QuoteVoice.Api.Domain;
namespace QuoteVoice.Api.Application;
public sealed record QuoteTotals(decimal ItemsSubtotal, decimal PackagesSubtotal, decimal Subtotal, decimal Discount, decimal Adjustment, decimal Tax, decimal Total);
public interface IPricingService { QuoteTotals Calculate(IEnumerable<QuotationItem> items, IEnumerable<QuotationPackage> packages, decimal discount, decimal taxRate, decimal adjustment); }
public sealed class PricingService : IPricingService
{
    public QuoteTotals Calculate(IEnumerable<QuotationItem> items, IEnumerable<QuotationPackage> packages, decimal discount, decimal taxRate, decimal adjustment)
    {
        if (discount is < 0 or > 1000000000m || taxRate is < 0 or > 100 || adjustment is < -10000000m or > 10000000m) throw new ArgumentException("Invalid pricing adjustment.");
        var lines = items.ToList(); var bundles = packages.ToList();
        if (lines.Count + bundles.Count is < 1 or > 200) throw new ArgumentException("A quotation must contain 1 to 200 lines.");
        if (lines.Any(x => x.UnitRate is < 0 or > 10000000m) || bundles.Any(x => x.FinalPrice is < 0 or > 1000000000m || x.IndividualValue is < 0 or > 1000000000m))
            throw new ArgumentException("Invalid line price.");
        var itemSubtotal = lines.Sum(x => Round(Checked(x.Quantity) * Round(x.UnitRate))); var packageSubtotal = bundles.Sum(x => Round(x.FinalPrice));
        var subtotal = Round(itemSubtotal + packageSubtotal); if (discount > subtotal) throw new ArgumentException("Discount cannot exceed subtotal.");
        var taxable = subtotal - Round(discount) + Round(adjustment);
        if (taxable < 0) throw new ArgumentException("Adjustments cannot make the total negative.");
        var tax = Round(taxable * Round(taxRate) / 100m);
        return new(itemSubtotal, packageSubtotal, subtotal, Round(discount), Round(adjustment), tax, Round(taxable + tax));
    }
    private static decimal Checked(int quantity) => quantity is > 0 and <= 10000 ? quantity : throw new ArgumentException("Quantity must be between 1 and 10,000.");
    private static decimal Round(decimal value) => decimal.Round(value, 2, MidpointRounding.AwayFromZero);
}
