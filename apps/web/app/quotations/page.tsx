"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Shell } from "@/components/Shell";
import { SearchBar } from "@/components/SearchBar";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import { useConfirm } from "@/components/ConfirmProvider";
import { api, money } from "@/lib/api";

type Quote = { id: string; number: string; campaignName: string; status: string; issueDate: string; expiryDate: string; currency: string; client: string; company?: string; total: number };
type Page = { items: Quote[]; total: number };
const STATUSES = ["Draft", "Generated", "Sent", "Viewed", "Accepted", "Rejected", "Expired", "Cancelled"];
const SORTS: [string, string][] = [["newest", "Newest first"], ["oldest", "Oldest first"], ["expiry", "Expiring soonest"], ["client", "Client A–Z"], ["number", "Quotation number"]];
const PAGE_SIZE = 20;

function expiryHint(q: Quote): { text: string; tone: "warn" | "late" | "" } {
  if (!["Generated", "Sent", "Viewed"].includes(q.status)) return { text: "", tone: "" };
  const days = Math.ceil((Date.parse(q.expiryDate + "T00:00:00Z") - Date.now()) / 86_400_000);
  if (days < 0) return { text: "Expired", tone: "late" };
  if (days <= 7) return { text: days === 0 ? "Expires today" : `Expires in ${days} day${days === 1 ? "" : "s"}`, tone: "warn" };
  return { text: "", tone: "" };
}

/** Spreadsheet-safe CSV cell: quoted, and neutralised if it could be read as a formula. */
const csvCell = (value: unknown) => {
  const s = String(value ?? "");
  return '"' + ((/^[=+\-@]/.test(s) ? "'" : "") + s).replace(/"/g, '""') + '"';
};

export default function Quotations() {
  const router = useRouter(), { toast } = useToast(), confirm = useConfirm();
  const [selected, setSelected] = useState<string[]>([]);
  const [input, setInput] = useState(""), [query, setQuery] = useState(""), [status, setStatus] = useState(""), [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1), [clientId, setClientId] = useState(""), [clientName, setClientName] = useState("");
  const [data, setData] = useState<Page>({ items: [], total: 0 }), [ready, setReady] = useState(false), [loading, setLoading] = useState(true), [error, setError] = useState(""), [busy, setBusy] = useState("");
  const first = useRef(true);

  useEffect(() => { setClientId(new URLSearchParams(location.search).get("clientId") || ""); setReady(true); }, []);
  useEffect(() => { // live search: apply 400 ms after typing stops (the Search button / Enter applies immediately)
    if (first.current) { first.current = false; return; }
    const timer = setTimeout(() => { setQuery(input.trim()); setPage(1); }, 400);
    return () => clearTimeout(timer);
  }, [input]);
  useEffect(() => {
    if (!clientId) { setClientName(""); return; }
    api<{ name: string; company?: string }>("/clients/" + encodeURIComponent(clientId)).then(c => setClientName(c.company || c.name)).catch(() => setClientName("this client"));
  }, [clientId]);

  const params = useCallback((p: number, size: number) =>
    `page=${p}&pageSize=${size}&sort=${sort}` + (query ? "&query=" + encodeURIComponent(query) : "") + (status ? "&status=" + status : "") + (clientId ? "&clientId=" + encodeURIComponent(clientId) : ""), [query, status, sort, clientId]);

  const load = useCallback(() => {
    if (!ready) return () => undefined;
    let current = true;
    setLoading(true);
    api<Page>("/quotations?" + params(page, PAGE_SIZE))
      .then(d => { if (current) { setData(d); setError(""); setSelected([]); } })
      .catch(e => { if (current) setError(e instanceof Error ? e.message : "Could not load quotations."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [ready, page, params]);
  useEffect(() => load(), [load]);

  const apply = () => { setQuery(input.trim()); setPage(1); };
  const filtersOn = !!(query || status || clientId);
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));

  async function duplicate(q: Quote) {
    setBusy(q.id);
    try { const copy = await api<{ id: string }>("/quotations/" + q.id + "/duplicate", { method: "POST" }); toast("Duplicated as a new draft."); router.push("/quotations/new/?draft=" + copy.id); }
    catch (e) { toast(e instanceof Error ? e.message : "Could not duplicate.", "error"); setBusy(""); }
  }

  async function removeSelected() {
    const n = selected.length;
    if (!await confirm({ title: `Delete ${n} quotation${n === 1 ? "" : "s"}?`, message: "They are permanently deleted, including their email history. This cannot be undone.", confirmLabel: `Delete ${n}`, tone: "danger" })) return;
    setBusy("delete");
    try { await api("/quotations/bulk-delete", { method: "POST", body: JSON.stringify({ ids: selected }) }); setSelected([]); setPage(1); load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not delete."); }
    finally { setBusy(""); }
  }

  async function exportCsv() {
    setBusy("export");
    try {
      const rows: Quote[] = [];
      for (let p = 1; p <= 50; p++) { // every page of the current filters, 100 at a time
        const d = await api<Page>("/quotations?" + params(p, 100));
        rows.push(...d.items);
        if (rows.length >= d.total || !d.items.length) break;
      }
      const header = ["Number", "Campaign", "Client", "Company", "Status", "Issue date", "Valid until", "Currency", "Total"];
      const csv = [header, ...rows.map(r => [r.number, r.campaignName, r.client, r.company, r.status, r.issueDate, r.expiryDate, r.currency, r.total.toFixed(2)])].map(r => r.map(csvCell).join(",")).join("\r\n");
      const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a"); a.href = url; a.download = "quotations.csv"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`Exported ${rows.length} quotation${rows.length === 1 ? "" : "s"}.`);
    } catch (e) { toast(e instanceof Error ? e.message : "Could not export.", "error"); }
    finally { setBusy(""); }
  }

  return <Shell>
    <header className="topbar"><div><div className="eyebrow">Your proposal history</div><h1 className="title">Quotations</h1><p className="muted">Search, filter and reopen any proposal you have made.</p></div>
      <div className="inline-actions"><button className="button secondary" disabled={!!busy || !data.total} onClick={exportCsv}>{busy === "export" ? "Exporting…" : "Export CSV"}</button><Link className="button" href="/quotations/new">＋ Create quotation</Link></div></header>

    <section className="card list-card">
      <div className="list-toolbar">
        <SearchBar label="Search quotations" placeholder="Search by number, campaign, client or company" value={input} onChange={setInput} onSubmit={apply}
          onClear={() => { setInput(""); setQuery(""); setPage(1); }} />
        <label className="sort-field">Sort<select value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <div className="chips" role="group" aria-label="Filter by status">
        {["", ...STATUSES].map(s => <button key={s || "all"} type="button" className={"chip" + (status === s ? " selected" : "")} aria-pressed={status === s} onClick={() => { setStatus(s); setPage(1); }}>{s || "All"}</button>)}
      </div>
      {clientId && <p className="filter-note">Showing quotations for <b>{clientName || "…"}</b>. <button type="button" className="link-button" onClick={() => { setClientId(""); setPage(1); history.replaceState(null, "", "/quotations/"); }}>Show all clients</button></p>}
      {error && <div className="error-notice" role="alert">{error}<button className="button secondary" onClick={() => load()}>Retry</button></div>}

      {loading && !data.items.length ? <div className="skeleton-list" role="status" aria-label="Loading quotations"><i /><i /><i /><i /></div>
        : data.items.length ? <>
          <p className="result-count" role="status">{data.total} quotation{data.total === 1 ? "" : "s"}{filtersOn ? " match your filters" : ""}{loading ? " · updating…" : ""}</p>
          {selected.length > 0 && <div className="bulk-bar" role="region" aria-label="Bulk actions"><b>{selected.length} selected</b><button className="button secondary small danger" disabled={!!busy} onClick={removeSelected}>{busy === "delete" ? "Deleting…" : "Delete selected"}</button><button className="link-button" onClick={() => setSelected([])}>Clear selection</button></div>}
          <div className="table-wrap"><table className="table data-table">
            <thead><tr><th style={{ width: 34 }}><input type="checkbox" className="check" aria-label="Select all on this page" checked={selected.length === data.items.length} onChange={e => setSelected(e.target.checked ? data.items.map(i => i.id) : [])} /></th><th>Quotation</th><th>Client</th><th>Status</th><th className="num">Amount</th><th>Valid until</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{data.items.map(q => { const hint = expiryHint(q); return <tr key={q.id}>
              <td className="cell-select"><input type="checkbox" className="check" aria-label={"Select " + q.number} checked={selected.includes(q.id)} onChange={e => setSelected(s => e.target.checked ? [...s, q.id] : s.filter(i => i !== q.id))} /></td>
              <td className="cell-main"><Link className="row-link" href={"/quotations/view/?id=" + q.id}><b>{q.campaignName}</b></Link><br /><span className="muted mono">{q.number}</span></td>
              <td data-label="Client"><span className="cell-val">{q.company || q.client}{q.company && <><br /><span className="muted">{q.client}</span></>}</span></td>
              <td data-label="Status"><StatusBadge status={q.status} /></td>
              <td className="num" data-label="Amount"><b>{money(q.total, q.currency)}</b></td>
              <td data-label="Valid until"><span className="cell-val">{q.expiryDate}{hint.text && <><br /><span className={"hint " + hint.tone}>{hint.text}</span></>}</span></td>
              <td className="cell-actions"><div className="inline-actions">
                <Link className="button secondary small" href={"/quotations/view/?id=" + q.id}>Open</Link>
                {q.status === "Draft" && <Link className="button secondary small" href={"/quotations/new/?draft=" + q.id}>Edit</Link>}
                <button className="button secondary small" disabled={busy === q.id} onClick={() => duplicate(q)}>{busy === q.id ? "…" : "Duplicate"}</button>
              </div></td></tr>; })}</tbody></table></div>
        </> : !error && <div className="empty"><h2>{filtersOn ? "No quotations match your search" : "Your first proposal is waiting."}</h2>
          <p>{filtersOn ? "Try a different word, or clear the filters." : "Start with a client and services, then preview, download and send."}</p>
          {filtersOn ? <button className="button secondary" onClick={() => { setInput(""); setQuery(""); setStatus(""); setPage(1); }}>Clear filters</button> : <Link className="button" href="/quotations/new">Create quotation</Link>}</div>}

      {data.total > PAGE_SIZE && <div className="pagination"><button className="button secondary" disabled={page === 1 || loading} onClick={() => setPage(p => p - 1)}>Previous</button><span>Page {page} of {pages}</span><button className="button secondary" disabled={page >= pages || loading} onClick={() => setPage(p => p + 1)}>Next</button></div>}
    </section>
  </Shell>;
}
