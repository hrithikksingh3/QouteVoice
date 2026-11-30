"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {Shell} from "@/components/Shell";
import {api} from "@/lib/api";
import {ClientEditor,type Client} from "@/components/ClientEditor";
import {EditorDialog} from "@/components/EditorDialog";
import {useToast} from "@/components/ToastProvider";
export default function Clients(){
 const [clients,setClients]=useState<Client[]>([]),[total,setTotal]=useState(0),[page,setPage]=useState(1),[query,setQuery]=useState("");
 const [loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[editor,setEditor]=useState<Client|null|undefined>(),[busy,setBusy]=useState("");
 const {toast}=useToast();
 const load=useCallback(async()=>{setLoading(true);setError("");try{const d=await api<{items:Client[];total:number}>("/clients/?page="+page+"&query="+encodeURIComponent(query));setClients(d.items);setTotal(d.total)}catch(e){setError(e instanceof Error?e.message:"Could not load clients.")}finally{setLoading(false)}},[page,query]);
 useEffect(()=>{void load()},[load]);
 async function archive(c:Client){if(!window.confirm("Archive "+c.name+"? Existing quotations will be retained."))return;setBusy(c.id);try{await api("/clients/"+c.id,{method:"DELETE"});setNotice("Client archived. Existing quotations are retained.");toast("Client archived.");await load()}catch(e){const message=e instanceof Error?e.message:"Could not archive client.";setError(message);toast(message,"error")}finally{setBusy("")}}
 return <Shell><header className="topbar"><div><div className="eyebrow">Your relationships</div><h1 className="title">Clients</h1><p className="muted">Save client details once. Edit them here and reuse them in every new quotation.</p></div><button className="button" onClick={()=>setEditor(null)}>＋ Add client</button></header>
 {error&&<div className="error-notice" role="alert">{error}<button className="button secondary" onClick={load}>Retry</button></div>}{notice&&<div className="notice" role="status">{notice}</div>}
 <section className="card"><label className="field search-field">Find a client<input type="search" placeholder="Name or company" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}}/></label>
 {loading?<p role="status">Loading clients…</p>:clients.length?<div className="table-wrap"><table className="table"><thead><tr><th>Client</th><th>Contact</th><th>Actions</th></tr></thead><tbody>{clients.map(c=><tr key={c.id}><td><b>{c.company||c.name}</b><br/>{c.company&&c.name}</td><td>{c.email||"No email added"}<br/>{c.phone}</td><td><div className="inline-actions"><button className="button secondary" onClick={()=>setEditor(c)}>Edit</button><Link className="button secondary" href={"/quotations/?clientId="+c.id}>History</Link><button className="button secondary danger" disabled={!!busy} onClick={()=>archive(c)}>{busy===c.id?"Archiving…":"Archive"}</button></div></td></tr>)}</tbody></table></div>:!error&&<div className="empty"><h2>{query?"No clients match your search":"Who is your next proposal for?"}</h2><p>Add a contact and their business. You can update all details later.</p><button className="button" onClick={()=>setEditor(null)}>Add your first client</button></div>}
 <div className="pagination"><button className="button secondary" disabled={page===1||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page} · {total} clients</span><button className="button secondary" disabled={page*20>=total||loading} onClick={()=>setPage(p=>p+1)}>Next</button></div></section>
 {editor!==undefined&&<EditorDialog title={editor?"Edit client":"Add a client"} onClose={()=>setEditor(undefined)}><ClientEditor client={editor||undefined} onCancel={()=>setEditor(undefined)} onSaved={()=>{setNotice(editor?"Client updated.":"Client created. Ready to create a quotation.");toast(editor?"Client updated.":"Client created.");setEditor(undefined);void load()}}/></EditorDialog>}
 </Shell>;
}

