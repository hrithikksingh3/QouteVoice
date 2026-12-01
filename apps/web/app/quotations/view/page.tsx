"use client";
import {useRouter,useSearchParams} from "next/navigation";
import Link from "next/link";
import {Suspense,useCallback,useEffect,useRef,useState} from "react";
import {Shell} from "@/components/Shell";
import {api,apiBlob,money} from "@/lib/api";
import {useToast} from "@/components/ToastProvider";
import {useConfirm} from "@/components/ConfirmProvider";
import {DEFAULT_EMAIL_MESSAGE,DEFAULT_EMAIL_SUBJECT,type Profile} from "@/lib/profile";
import {fillTemplate} from "@/lib/template";
type Quote={id:string;number:string;campaignName:string;currency:string;status:string;issueDate:string;expiryDate:string;paymentTerms?:string;terms?:string;notes?:string;client?:{name:string;company?:string;email?:string};items:{id:string;platform:string;name:string;quantity:number;unitRate:number}[];packages:{id:string;name:string;finalPrice:number}[]};
type Detail={quotation:Quote;totals:{subtotal:number;discount:number;adjustment:number;tax:number;total:number}};
type Event={type:string;createdAt:string};
export default function QuoteDetailPage(){return <Suspense fallback={null}><QuoteDetail/></Suspense>}
function QuoteDetail(){
  const id=useSearchParams().get("id")||"",router=useRouter();
  const [data,setData]=useState<Detail>(),[events,setEvents]=useState<Event[]>([]),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState("");
  const {toast}=useToast();const confirm=useConfirm();
  const [recipient,setRecipient]=useState(""),[subject,setSubject]=useState(""),[message,setMessage]=useState(""),[includeExcel,setIncludeExcel]=useState(true);
  const attempt=useRef({payload:"",key:""});
  const load=useCallback(async()=>{
    const [detail,history]=await Promise.all([api<Detail>("/quotations/"+id),api<Event[]>("/quotations/"+id+"/history")]);
    setData(detail);setEvents(history);return detail;
  },[id]);
  useEffect(()=>{Promise.all([load(),api<Profile>("/profile").catch(()=>undefined)]).then(([d,profile])=>{
    const business=profile?.businessName||profile?.name||"";
    const vars={number:d.quotation.number,client:d.quotation.client?.name||d.quotation.client?.company||"there",campaign:d.quotation.campaignName,total:money(d.totals.total,d.quotation.currency),validUntil:d.quotation.expiryDate,business};
    setRecipient(d.quotation.client?.email||"");setSubject(fillTemplate(profile?.emailSubjectTemplate||DEFAULT_EMAIL_SUBJECT,vars));setMessage(fillTemplate(profile?.emailMessageTemplate||DEFAULT_EMAIL_MESSAGE,vars))}).catch(e=>setError(e.message))},[load]);
  async function action(name:string,perform:()=>Promise<void>){if(busy)return;setBusy(name);setError("");setNotice("");try{await perform()}catch(e){const message=e instanceof Error?e.message:"The request could not be completed.";setError(message);toast(message,"error")}finally{setBusy("")}}
  async function download(format:"pdf"|"xlsx"){
    await action(format,async()=>{
      const blob=await apiBlob("/quotations/"+id+"/generate/"+format);
      const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="quotation-"+data!.quotation.number.replace(/[^a-zA-Z0-9-]/g,"")+"."+format;
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      setNotice(format.toUpperCase()+" downloaded.");toast(format.toUpperCase()+" downloaded.");await load();
    });
  }
  async function send(e:React.FormEvent){e.preventDefault();await action("send",async()=>{
    const payload=JSON.stringify({recipient,subject,message,includeExcel});
    if(attempt.current.payload!==payload)attempt.current={payload,key:crypto.randomUUID()};
    const result=await api<{status:string}>("/quotations/"+id+"/send",{method:"POST",body:JSON.stringify({...JSON.parse(payload),idempotencyKey:attempt.current.key})});
    if(result.status==="sent"){setNotice("Quotation sent.");toast("Quotation sent.");await load()}
    else setError(result.status==="pending"?"Delivery is awaiting confirmation. Do not resend yet.":"Delivery could not be confirmed. Check your Resend delivery log before starting a new send attempt.");
  })}
  const q=data?.quotation,t=data?.totals;
  return <Shell><header className="topbar"><div><div className="eyebrow">Quotation preview</div><h1 className="title">{q?.number||"Quotation"}</h1></div><div className="inline-actions"><Link className="button secondary" href="/quotations">All quotations</Link>{q?.status==="Draft"&&<Link className="button secondary" href={"/quotations/new/?draft="+id}>Edit draft</Link>}{q&&<button disabled={!!busy} className="button secondary" onClick={()=>action("duplicate",async()=>{const copy=await api<{id:string}>("/quotations/"+id+"/duplicate",{method:"POST"});router.push("/quotations/new/?draft="+copy.id)})}>Duplicate</button>}{q&&<button disabled={!!busy} className="button secondary danger" onClick={async()=>{if(await confirm({title:"Delete "+q.number+"?",message:"This permanently deletes the quotation and its email history. This cannot be undone.",confirmLabel:"Delete quotation",tone:"danger"}))void action("delete",async()=>{await api("/quotations/"+id,{method:"DELETE"});router.push("/quotations/")})}}>Delete</button>}</div></header>
    {error&&<div className="error-notice" role="alert">{error}</div>}{notice&&<div className="notice" role="status">{notice}</div>}
    {!q||!t?<div className="card"><p>{error?"Quotation could not be loaded.":"Loading quotation…"}</p>{error&&<button className="button" onClick={()=>load().catch(e=>setError(e.message))}>Try again</button>}</div>:
    <div className="grid split"><section className="card"><div className="total-row"><div><h2>{q.client?.company||q.client?.name}</h2><p className="muted">{q.campaignName}<br/>Issued {q.issueDate} · Valid until {q.expiryDate}</p></div><span className="badge">{q.status}</span></div>
      <div className="table-wrap"><table className="table"><thead><tr><th>Deliverable</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>{q.items.map(i=><tr key={i.id}><td>{i.platform} · {i.name}</td><td>{i.quantity}</td><td>{money(i.unitRate,q.currency)}</td><td>{money(i.quantity*i.unitRate,q.currency)}</td></tr>)}{q.packages.map(p=><tr key={p.id}><td colSpan={3}>Package · {p.name}</td><td>{money(p.finalPrice,q.currency)}</td></tr>)}</tbody></table></div>
      {(["subtotal","discount","adjustment","tax","total"] as const).map(k=><div key={k} className={"total-row "+(k==="total"?"grand":"")}><span>{k[0].toUpperCase()+k.slice(1)}</span><span>{k==="discount"?"−":""}{money(t[k],q.currency)}</span></div>)}
      <hr/>{q.paymentTerms&&<><h2>Payment terms</h2><p style={{whiteSpace:"pre-wrap"}}>{q.paymentTerms}</p></>}{q.terms&&<><h2>Terms & conditions</h2><p style={{whiteSpace:"pre-wrap"}}>{q.terms}</p></>}{q.notes&&<p style={{whiteSpace:"pre-wrap"}}>{q.notes}</p>}
      <h2>Activity</h2>{events.map((e,i)=><p className="muted" key={i}>{e.type.replaceAll("_"," ").toLowerCase()} · {new Date(e.createdAt).toLocaleString()}</p>)}
    </section><aside className="stack"><section className="card stack"><h2>Generate & download</h2><button disabled={!!busy} className="button" onClick={()=>download("pdf")}>{busy==="pdf"?"Generating…":"Download PDF"}</button><button disabled={!!busy} className="button secondary" onClick={()=>download("xlsx")}>{busy==="xlsx"?"Generating…":"Download Excel"}</button></section>
      {["Draft","Generated","Sent"].includes(q.status)&&<form className="card stack" onSubmit={send}><h2>Send to your client</h2><label className="field">Recipient<input required type="email" maxLength={254} value={recipient} onChange={e=>setRecipient(e.target.value)}/></label><label className="field">Subject<input required maxLength={150} value={subject} onChange={e=>setSubject(e.target.value)}/></label><label className="field">Message<textarea required maxLength={4000} value={message} onChange={e=>setMessage(e.target.value)}/></label><label><input type="checkbox" checked={includeExcel} onChange={e=>setIncludeExcel(e.target.checked)}/> Attach Excel too (PDF is always attached)</label><button className="button" disabled={!!busy}>{busy==="send"?"Sending…":"Send quotation"}</button></form>}
      <section className="card stack"><h2>Quotation status</h2><p className="muted">Record your client’s decision here. This does not provide an electronic signature.</p><div className="inline-actions">{(["Sent","Viewed"].includes(q.status)?["Accepted","Rejected","Cancelled"]:["Draft","Generated"].includes(q.status)?["Cancelled"]:[]).map(status=><button key={status} className="button secondary" disabled={!!busy} onClick={async()=>{if(await confirm({title:"Mark as "+status.toLowerCase()+"?",message:"Record your client’s decision on this quotation.",confirmLabel:"Mark "+status.toLowerCase()}))void action("status",async()=>{await api("/quotations/"+id+"/status",{method:"POST",body:JSON.stringify({status})});toast("Quotation marked "+status.toLowerCase()+".");await load()})}}>Mark {status.toLowerCase()}</button>)}</div></section>
    </aside></div>}
  </Shell>;
}
