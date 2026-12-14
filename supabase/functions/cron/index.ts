// Called by GitHub Actions (see .github/workflows/cron.yml): weekly summary + pending reminders.
import { db, env, lastDaysRange } from "../_shared/config.ts";
import { budgetsReport, buildSummary } from "../_shared/summary.ts";
import { send } from "../_shared/telegram.ts";

Deno.serve(async (req) => {
  if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) {
    return new Response("unauthorized", { status: 401 });
  }
  const task = new URL(req.url).searchParams.get("task") ?? "weekly";

  if (task === "weekly") {
    const r = lastDaysRange(7);
    await send(await buildSummary(r.from, r.to, "Your week"));
    const budgets = await budgetsReport();
    if (!budgets.startsWith("No budgets")) await send(budgets);
  } else if (task === "pending") {
    const { count } = await db.from("expenses").select("id", { count: "exact", head: true }).eq("status", "pending");
    if (count) await send(`🕒 You have <b>${count}</b> uncategorized expense(s). Send /pending to tag them.`);
  }
  return new Response("ok");
});
