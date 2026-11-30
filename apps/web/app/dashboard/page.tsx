"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {Shell} from "@/components/Shell";
import {SetupGuide} from "@/components/SetupGuide";
import {api,money} from "@/lib/api";
type Dashboard={metrics:{totalQuotations:number;drafts:number;sent:number;accepted:number;quotedValue:number};recentQuotations:{id:string;number:string;campaignName:string;status:string;client:string;total:number;currency:string}[];recentClients:{id:string;name:string;company?:string}[];packages:{id:string;name:string;description?:string}[]};
export default function Dashboard(){
 const [data,setData]=useState<Dashboard>(),[services,setServices]=useState(0),[error,setError]=useState("");
 async function load(){setError("");try{const[d,s]=await Promise.all([api<Dashboard>("/dashboard"),api<{active:boolean}[]>("/deliverables")]);setData(d);setServices(s.filter(x=>x.active).length)}catch(e){setError(e instanceof Error?e.message:"Could not load overview.")}}
 useEffect(()=>{void load()},[]);
 return <Shell><header className="topbar"><div><div className="eyebrow">Your business, in focus</div><h1 className="title">Let’s turn your work into a proposal.</h1></div><Link className="button" href="/quotations/new">＋ Create quotation</Link></header>
 {error?<div className="error-notice" role="alert">{error}<button className="button secondary" onClick={load}>Try again</button></div>:!data?<div className="card" role="status">Loading your workspace…</div>:<>
 {data.metrics.totalQuotations===0&&<SetupGuide services={services} clients={data.recentClients.length} quotations={data.metrics.totalQuotations}/>}
 <section className="grid metrics">{[["All quotations",data.metrics.totalQuotations],["Drafts",data.metrics.drafts],["Sent",data.metrics.sent],["Accepted",data.metrics.accepted]].map(([label,value])=><div className="card" key={label}><div className="metric-label">{label}</div><div className="metric-value">{value}</div></div>)}</section>
 <section className="grid split" style={{marginTop:24}}><div className="card"><header className="topbar"><h2>Recent quotations</h2><Link href="/quotations">View all →</Link></header>{data.recentQuotations.length?<div className="table-wrap"><table className="table"><thead><tr><th>Quotation</th><th>Status</th><th>Total</th></tr></thead><tbody>{data.recentQuotations.map(q=><tr key={q.id}><td><Link href={"/quotations/view/?id="+q.id}><b>{q.campaignName}</b><br/><span className="muted">{q.number} · {q.client}</span></Link></td><td><span className="badge">{q.status}</span></td><td>{money(q.total,q.currency)}</td></tr>)}</tbody></table></div>:<div className="empty"><h2>Your next collaboration starts here.</h2><p>Follow the setup steps above, or create your first quotation and add everything as you go.</p><Link className="button" href="/quotations/new">Create quotation</Link></div>}</div>
 <aside className="stack"><section className="card"><h2>Recent clients</h2>{data.recentClients.map(c=><p key={c.id}><Link href={"/quotations/?clientId="+c.id}>{c.company||c.name} →</Link></p>)}{!data.recentClients.length&&<p className="muted">Your client directory is empty.</p>}<Link className="button secondary" href="/clients">Manage clients</Link></section><section className="card"><h2>Reusable packages</h2>{data.packages.map(p=><p key={p.id}>{p.name}</p>)}{!data.packages.length&&<p className="muted">Optional bundles help you quote repeat work faster.</p>}<Link className="button secondary" href="/packages">Manage packages</Link></section></aside></section></>}
 </Shell>;
}

