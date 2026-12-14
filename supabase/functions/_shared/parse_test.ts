import { merchantKey, parseSmsRegex } from "./parse.ts";

function eq(actual: unknown, expected: unknown, msg = "") {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}\n  expected ${e}\n  got      ${a}`);
}

const cases: [string, string, unknown][] = [
  ["generic UPI", "Rs 450 debited at SWIGGY via UPI",
    { amount: 450, direction: "debit", merchant: "SWIGGY" }],
  ["HDFC sent", "Sent Rs.450.00 From HDFC Bank A/c *1234 To SWIGGY On 12/12/26 Ref 123456789",
    { amount: 450, direction: "debit", merchant: "SWIGGY" }],
  ["SBI", "Dear UPI user A/C X1234 debited by 450.0 on date 12Dec26 trf to SWIGGY Refno 987654",
    { amount: 450, direction: "debit", merchant: "SWIGGY" }],
  ["ICICI", "ICICI Bank Acct XX123 debited for Rs 1,250.50 on 12-Dec-26; ZOMATO credited. UPI:123456",
    { amount: 1250.5, direction: "debit", merchant: "ZOMATO" }],
  ["Kotak VPA", "Sent Rs.220.00 from Kotak Bank AC X1234 to uber@ybl on 12-12-26.UPI Ref 123",
    { amount: 220, direction: "debit", merchant: "uber" }],
  ["Axis", "INR 99.00 debited A/c no. XX1234 12-12-26, 10:10:10 UPI/P2M/1234567/NETFLIX SMS BLOCK UPI to 18001234",
    { amount: 99, direction: "debit", merchant: "NETFLIX" }],
  ["Card spend", "Spent Rs.2499 on HDFC Bank Card x1234 at AMAZON on 2026-12-12:10:10:10. Avl bal Rs 50000",
    { amount: 2499, direction: "debit", merchant: "AMAZON" }],
  ["credit", "Rs 5000 credited to A/c XX1234 on 12-12-26 by UPI from john@oksbi",
    { amount: 5000, direction: "credit", merchant: "john" }],
  ["rupee symbol", "₹350 paid to BLINKIT via UPI", { amount: 350, direction: "debit", merchant: "BLINKIT" }],
];
for (const [name, sms, want] of cases) {
  Deno.test(name, () => eq(parseSmsRegex(sms), want, sms));
}
Deno.test("OTP ignored", () => eq(parseSmsRegex("123456 is your OTP for txn of Rs 450 at SWIGGY"), null));
Deno.test("bill reminder ignored", () => eq(parseSmsRegex("Your bill of Rs 1200 is due on 15 Dec"), null));
Deno.test("balance alert ignored", () => eq(parseSmsRegex("Avl bal in A/c XX1234 is Rs 5000"), null));
Deno.test("merchant key", () => {
  eq(merchantKey("Swiggy Instamart Pvt"), "swiggy instamart");
  eq(merchantKey("swiggy@ybl"), "swiggy");
});
