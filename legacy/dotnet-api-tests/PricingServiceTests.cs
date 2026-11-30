using System; using Xunit; using QuoteVoice.Api.Application; using QuoteVoice.Api.Domain;
namespace QuoteVoice.Api.Tests;
public sealed class PricingServiceTests
{
    [Fact] public void Computes_totals_with_discount_adjustment_and_tax() { var sut=new PricingService(); var result=sut.Calculate([new QuotationItem{Quantity=2,UnitRate=15000}],[],5000,18,0); Assert.Equal(30000,result.Subtotal);Assert.Equal(4500,result.Tax);Assert.Equal(29500,result.Total); }
    [Fact] public void Rejects_discount_larger_than_subtotal() { var sut=new PricingService();Assert.Throws<ArgumentException>(()=>sut.Calculate([new QuotationItem{Quantity=1,UnitRate=100}],[],101,0,0)); }
    [Fact] public void Rejects_invalid_quantity() { var sut=new PricingService();Assert.Throws<ArgumentException>(()=>sut.Calculate([new QuotationItem{Quantity=0,UnitRate=100}],[],0,0,0)); }
}
