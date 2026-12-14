import { CATEGORIES } from "./config.ts";

const KEYWORDS: Record<string, string[]> = {
  Dining: ["swiggy", "zomato", "dominos", "mcdonald", "kfc", "starbucks", "cafe", "restaurant", "dunzo cafe", "eatsure", "pizza", "biryani", "hotel"],
  Groceries: ["bigbasket", "blinkit", "zepto", "instamart", "dmart", "jiomart", "reliance fresh", "more retail", "milk", "grocery"],
  Travel: ["uber", "ola", "rapido", "irctc", "redbus", "makemytrip", "goibibo", "indigo", "air india", "metro", "fastag", "petrol", "fuel", "yatra"],
  Shopping: ["amazon", "flipkart", "myntra", "ajio", "meesho", "nykaa", "decathlon", "croma"],
  Bills: ["jio", "airtel", "vodafone", "vi ", "bescom", "kseb", "electricity", "tata power", "broadband", "recharge", "gas", "insurance", "lic"],
  Entertainment: ["netflix", "spotify", "bookmyshow", "hotstar", "prime video", "youtube", "pvr", "inox", "sonyliv"],
  Health: ["apollo", "pharmacy", "medplus", "1mg", "pharmeasy", "hospital", "clinic", "netmeds", "lab"],
};

/** Cheap keyword guess, used only as a *suggestion* for SMS and as a default for manual entries. */
export function guessCategory(merchant: string | null | undefined): string | null {
  if (!merchant) return null;
  const m = merchant.toLowerCase();
  for (const [cat, words] of Object.entries(KEYWORDS)) {
    if (words.some((w) => m.includes(w.trim()))) return cat;
  }
  return null;
}

export function normalizeCategory(c: unknown): string | null {
  if (typeof c !== "string") return null;
  return CATEGORIES.find((x) => x.toLowerCase() === c.trim().toLowerCase()) ?? null;
}
