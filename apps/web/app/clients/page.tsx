"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Shell } from "@/components/Shell";
import { SearchBar } from "@/components/SearchBar";
import { api } from "@/lib/api";
import { ClientEditor, type Client } from "@/components/ClientEditor";
import { EditorDialog } from "@/components/EditorDialog";
import { useToast } from "@/components/ToastProvider";
import { useConfirm } from "@/components/ConfirmProvider";
import { ApiError } from "@/lib/errors";

type Row = Client & { quotationCount?: number };
const SORTS: [string, string][] = [["name", "Name A–Z"], ["company", "Company A–Z"], ["newest", "Newest first"], ["oldest", "Oldest first"]];
const PAGE_SIZE = 20;

export default function Clients() {
  const [clients, setClients] = useState<Row[]>([]), [total, setTotal] = useState(0), [page, setPage] = useState(1);
  const [input, setInput] = useState(""), [query, setQuery] = useState(""), [sort, setSort] = useState("name");
  const [loading, setLoading] = useState(true), [error, setError] = useState(""), [notice, setNotice] = useState(""), [editor, setEditor] = useState<Client | null | undefined>(), [busy, setBusy] = useState("");
  const { toast } = useToast();
  const confirm = useConfirm();
  const first = useRef(true);

  useEffect(() => { // live search 400 ms after typing stops; the Search button / Enter applies immediately
    if (first.current) { first.current = false; return; }
    const timer = setTimeout(() => { setQuery(input.trim()); setPage(1); }, 400);
    return () => clearTimeout(timer);
  }, [input]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const d = await api<{ items: Row[]; total: number }>("/clients?page=" + page + "&sort=" + sort + "&query=" + encodeURIComponent(query));
      setClients(d.items); setTotal(d.total);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load clients."); }
    finally { setLoading(false); }
  }, [page, query, sort]);
  useEffect(() => { void load(); }, [load]);

  async function remove(c: Client) {
    const name = c.company || c.name;
    if (!await confirm({ title: "Delete " + name + "?", message: "This permanently removes the client. It cannot be undone.", confirmLabel: "Delete client", tone: "danger" })) return;
    setBusy(c.id);
    try {
      try { await api("/clients/" + c.id, { method: "DELETE" }); }
      catch (e) {
        if (!(e instanceof ApiError) || e.code !== "CLIENT_HAS_QUOTATIONS") throw e;
        const n = e.details?.quotations ?? "some";
        if (!await confirm({ title: "Also delete " + n + " quotation(s)?", message: name + " has " + n + " quotation(s). Deleting the client permanently deletes them too.", confirmLabel: "Delete client and quotations", tone: "danger" })) return;
        await api("/clients/" + c.id + "?cascade=1", { method: "DELETE" });
      }
      setNotice(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not delete client."); }
    finally { setBusy(""); }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return <Shell>
    <header className="topbar"><div><div className="eyebrow">Your relationships</div><h1 className="title">Clients</h1><p className="muted">Save client details once. Edit them here and reuse them in every new quotation.</p></div>
      <button className="button" onClick={() => setEditor(null)}>＋ Add client</button></header>
    {error && <div className="error-notice" role="alert">{error}<button className="button secondary" onClick={load}>Retry</button></div>}
    {notice && <div className="notice" role="status">{notice}</div>}
    <section className="card list-card">
      <div className="list-toolbar">
        <SearchBar label="Search clients" placeholder="Search by name, company or email" value={input} onChange={setInput}
          onSubmit={() => { setQuery(input.trim()); setPage(1); }} onClear={() => { setInput(""); setQuery(""); setPage(1); }} />
        <label className="sort-field">Sort<select value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      {loading && !clients.length ? <div className="skeleton-list" role="status" aria-label="Loading clients"><i /><i /><i /></div>
        : clients.length ? <>
          <p className="result-count" role="status">{total} client{total === 1 ? "" : "s"}{query ? " match your search" : ""}{loading ? " · updating…" : ""}</p>
          <div className="table-wrap"><table className="table data-table">
            <thead><tr><th>Client</th><th>Contact</th><th className="num">Quotations</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{clients.map(c => <tr key={c.id}>
              <td className="cell-main"><b>{c.company || c.name}</b>{c.company && <><br /><span className="muted">{c.name}</span></>}</td>
              <td data-label="Contact"><span className="cell-val">{c.email || <span className="muted">No email added</span>}{c.phone && <><br /><span className="muted">{c.phone}</span></>}</span></td>
              <td className="num" data-label="Quotations">{c.quotationCount ? <Link href={"/quotations/?clientId=" + c.id}>{c.quotationCount} →</Link> : <span className="muted">0</span>}</td>
              <td className="cell-actions"><div className="inline-actions">
                <button className="button secondary small" onClick={() => setEditor(c)}>Edit</button>
                <Link className="button secondary small" href={"/quotations/new/?client=" + c.id}>New quotation</Link>
                <button className="button secondary small danger" disabled={!!busy} onClick={() => remove(c)}>{busy === c.id ? "Deleting…" : "Delete"}</button>
              </div></td></tr>)}</tbody></table></div>
        </> : !error && <div className="empty"><h2>{query ? "No clients match your search" : "Who is your next proposal for?"}</h2>
          <p>{query ? "Try a different name, company or email." : "Add a contact and their business. You can update all details later."}</p>
          {query ? <button className="button secondary" onClick={() => { setInput(""); setQuery(""); }}>Clear search</button> : <button className="button" onClick={() => setEditor(null)}>Add your first client</button>}</div>}
      {total > PAGE_SIZE && <div className="pagination"><button className="button secondary" disabled={page === 1 || loading} onClick={() => setPage(p => p - 1)}>Previous</button><span>Page {page} of {pages}</span><button className="button secondary" disabled={page >= pages || loading} onClick={() => setPage(p => p + 1)}>Next</button></div>}
    </section>
    {editor !== undefined && <EditorDialog title={editor ? "Edit client" : "Add a client"} onClose={() => setEditor(undefined)}><ClientEditor client={editor || undefined} onCancel={() => setEditor(undefined)} onSaved={() => { setNotice(editor ? "Client updated." : "Client created. Ready to create a quotation."); toast(editor ? "Client updated." : "Client created."); setEditor(undefined); void load(); }} /></EditorDialog>}
  </Shell>;
}
