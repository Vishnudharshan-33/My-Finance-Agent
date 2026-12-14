"""Streamlit dashboard for the expense tracker (reads from Supabase)."""
import hmac
from datetime import date

import pandas as pd
import plotly.express as px
import requests
import streamlit as st

st.set_page_config(page_title="My Expenses", page_icon="💸", layout="wide")

SB_URL = st.secrets["SUPABASE_URL"].rstrip("/")
SB_KEY = st.secrets["SUPABASE_KEY"]  # service-role key (kept server-side in Streamlit secrets)
#HEADERS = {"apikey": SB_KEY, "Authorization": f"Bearer {SB_KEY}"}
HEADERS = {"apikey": SB_KEY}

# ---- simple password gate (Streamlit Cloud apps are public by URL) ----
def gate() -> None:
    pw = st.secrets.get("APP_PASSWORD")
    if not pw or st.session_state.get("ok"):
        return
    entered = st.text_input("Password", type="password")
    if entered and hmac.compare_digest(entered, pw):
        st.session_state["ok"] = True
        st.rerun()
    elif entered:
        st.error("Wrong password")
    st.stop()


gate()


@st.cache_data(ttl=60)
def fetch(table: str, params: str = "select=*") -> pd.DataFrame:
    rows, offset = [], 0
    while True:
        r = requests.get(
            f"{SB_URL}/rest/v1/{table}?{params}",
            headers={**HEADERS, "Range": f"{offset}-{offset + 999}"},
            timeout=30,
        )
        r.raise_for_status()
        chunk = r.json()
        rows += chunk
        if len(chunk) < 1000:
            break
        offset += 1000
    return pd.DataFrame(rows)


exp = fetch("expenses", "select=*&order=txn_at.desc")
budgets = fetch("budgets")

st.title("💸 My Expenses")
if exp.empty:
    st.info("No expenses yet. Send yourself a bank SMS or message the Telegram bot.")
    st.stop()

exp["txn_at"] = pd.to_datetime(exp["txn_at"], utc=True).dt.tz_convert("Asia/Kolkata")
exp["amount"] = exp["amount"].astype(float)
exp["month"] = exp["txn_at"].dt.strftime("%Y-%m")
exp["category"] = exp["category"].fillna("Uncategorized")
exp["merchant"] = exp["merchant"].fillna("Unknown")

months = sorted(exp["month"].unique(), reverse=True)
sel = st.sidebar.selectbox("Month", months)
cats = sorted(exp["category"].unique())
cat_filter = st.sidebar.multiselect("Categories", cats, default=cats)

spend = exp[(exp.direction == "debit") & (exp.status != "ignored")]
cur = spend[(spend.month == sel) & (spend.category.isin(cat_filter))]
prev_month = (pd.Period(sel) - 1).strftime("%Y-%m")
prev_total = spend[spend.month == prev_month].amount.sum()
income = exp[(exp.direction == "credit") & (exp.month == sel)].amount.sum()

c1, c2, c3, c4 = st.columns(4)
total = cur.amount.sum()
c1.metric("Spent", f"₹{total:,.0f}", None if not prev_total else f"{(total - prev_total) / prev_total * 100:+.0f}% vs last month", delta_color="inverse")
c2.metric("Transactions", len(cur))
c3.metric("Biggest category", cur.groupby("category").amount.sum().idxmax() if len(cur) else "-")
c4.metric("Money in", f"₹{income:,.0f}")

pending = exp[(exp.status == "pending") & (exp.direction == "debit")]
if len(pending):
    st.warning(f"{len(pending)} expense(s) still need a category – tag them in Telegram with /pending")

left, right = st.columns(2)
if len(cur):
    by_cat = cur.groupby("category", as_index=False).amount.sum()
    left.plotly_chart(px.pie(by_cat, names="category", values="amount", hole=0.45, title="By category"), use_container_width=True)
    daily = cur.assign(day=cur.txn_at.dt.date).groupby("day", as_index=False).amount.sum()
    right.plotly_chart(px.bar(daily, x="day", y="amount", title="Daily spend"), use_container_width=True)

    l2, r2 = st.columns(2)
    top = cur.groupby("merchant", as_index=False).amount.sum().nlargest(10, "amount")
    l2.plotly_chart(px.bar(top, x="amount", y="merchant", orientation="h", title="Top merchants").update_yaxes(autorange="reversed"), use_container_width=True)

    if not budgets.empty:
        r2.subheader("Budgets")
        month_spend = spend[spend.month == sel].groupby("category").amount.sum()
        for _, b in budgets.iterrows():
            used = float(month_spend.get(b["category"], 0))
            lim = float(b["monthly_limit"])
            r2.write(f"**{b['category']}** · ₹{used:,.0f} / ₹{lim:,.0f}")
            r2.progress(min(used / lim, 1.0))

    st.subheader("Transactions")
    view = cur[["txn_at", "merchant", "category", "amount", "note", "source"]].copy()
    view["txn_at"] = view["txn_at"].dt.strftime("%d %b %H:%M")
    st.dataframe(view, use_container_width=True, hide_index=True)
    st.download_button("Download CSV", cur.to_csv(index=False), f"expenses_{sel}.csv", "text/csv")
else:
    st.info("No expenses for this selection.")
