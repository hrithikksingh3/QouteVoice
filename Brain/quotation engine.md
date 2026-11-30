# Quotation engine

All currency values are .NET `decimal`, rounded to two decimal places using midpoint-away-from-zero. The server calculates: `items subtotal + package final prices = subtotal`; `subtotal − discount + adjustment = taxable amount`; `taxable amount × tax rate = tax`; `taxable amount + tax = total`. Quantities are 1–10,000, tax is 0–100%, and discounts cannot exceed subtotal. The browser preview is advisory only.

