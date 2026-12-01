"use client";
import Link from "next/link";
import {useEffect,useMemo,useRef,useState} from "react";
import {Shell} from "@/components/Shell";
import {api,money} from "@/lib/api";
import {ApiError} from "@/lib/errors";
import {EditorDialog} from "@/components/EditorDialog";
import {ClientEditor} from "@/components/ClientEditor";
import {DeliverableEditor} from "@/components/DeliverableEditor";

type Client={id:string;name:string;company?:string};
type Deliverable={id:string;platform:string;name:string;defaultRate:number;currency:string;active:boolean};
type Package={id:string;name:string;description?:string;individualValue:number;finalPrice:number;active:boolean;currency:string};
type Item={platform:string;name:string;quantity:number;unitRate:number};
type Bundle={name:string;description?:string;individualValue:number;finalPrice:number};
type Draft={clientId:string;campaignName:string;issueDate:string;expiryDate:string;currency:string;discountAmount:number;taxRate:number;adjustmentAmount:number;paymentTerms:string;terms:string;notes:string;reference?:string|null;items:Item[];packages:Bundle[]};
type Totals={subtotal:number;discount:number;adjustment:number;tax:number;total:number};
const today=()=>new Date().toISOString().slice(0,10);
const initial:Draft={clientId:"",campaignName:"",issueDate:today(),expiryDate:new Date(Date.now()+30*864e5).toISOString().slice(0,10),currency:"INR",discountAmount:0,taxRate:0,adjustmentAmount:0,paymentTerms:"",terms:"",notes:"",items:[],packages:[]};

export default function NewQuote(){
  const [draft,setDraft]=useState<Draft>(initial);
  const [editor,setEditor]=useState<"client"|"service"|null>(null);
  const [clients,setClients]=useState<Client[]>([]),[catalog,setCatalog]=useState<Deliverable[]>([]),[packages,setPackages]=useState<Package[]>([]);
  const [platform,setPlatform]=useState(""),[ready,setReady]=useState(false),[error,setError]=useState(""),[totals,setTotals]=useState<Totals>();
  const [id,setId]=useState(""),[saving,setSaving]=useState(false),[saved,setSaved]=useState(""),[retry,setRetry]=useState(0),[dirty,setDirty]=useState(false);
  const idRef=useRef(""),inFlight=useRef(false),pendingSave=useRef(false),serializedRef=useRef(""),validRef=useRef(false),conflictRetry=useRef(false),editRevision=useRef(0),savedRevision=useRef(0);
  const serialized=JSON.stringify(draft);
  const valid=!!draft.clientId&&!!draft.campaignName.trim()&&draft.items.length+draft.packages.length>0&&draft.expiryDate>=draft.issueDate;
  useEffect(()=>{serializedRef.current=serialized;validRef.current=valid},[serialized,valid]);
  useEffect(()=>{
    let live=true;
    async function load(){
      try{
        const [c,d,p,profile]=await Promise.all([api<{items:Client[]}>("/clients?pageSize=100"),api<Deliverable[]>("/deliverables"),api<Package[]>("/packages"),api<{currency:string;defaultTerms?:string;defaultPaymentTerms?:string;defaultTaxRate?:number;defaultValidityDays?:number;defaultNotes?:string}>("/profile")]);
        const edit=new URLSearchParams(location.search).get("draft");
        const preselect=new URLSearchParams(location.search).get("client")||"";
        let next={...initial,currency:profile.currency,paymentTerms:profile.defaultPaymentTerms||"",terms:profile.defaultTerms||"",taxRate:profile.defaultTaxRate||0,notes:profile.defaultNotes||"",
          expiryDate:new Date(Date.now()+(profile.defaultValidityDays||30)*864e5).toISOString().slice(0,10),clientId:c.items.some(x=>x.id===preselect)?preselect:""};
        if(edit){
          const detail=await api<{quotation:Draft&{status:string}}>("/quotations/"+encodeURIComponent(edit));
          if(detail.quotation.status!=="Draft")throw new Error("This quotation is no longer a draft. Duplicate it to make changes.");
          next={...detail.quotation,paymentTerms:detail.quotation.paymentTerms||"",terms:detail.quotation.terms||"",notes:detail.quotation.notes||""};
          idRef.current=edit;setId(edit);savedRevision.current=editRevision.current;
        }
        if(live){setClients(c.items);setCatalog(d.filter(x=>x.active));setPackages(p.filter(x=>x.active));setDraft(next);setDirty(false);setReady(true)}
      }catch(e){if(live)setError(e instanceof Error?e.message:"Could not open the builder.")}
    }
    void load();return()=>{live=false};
  },[]);
  useEffect(()=>{
    if(!ready||!valid){setTotals(undefined);return}
    const controller=new AbortController();
    const timeout=setTimeout(()=>{api<Totals>("/quotations/calculate",{method:"POST",body:serialized,signal:controller.signal})
      .then(setTotals).catch(e=>{if(!controller.signal.aborted){setTotals(undefined);setError(e.message)}})},450);
    return()=>{clearTimeout(timeout);controller.abort()};
  },[ready,valid,serialized]);
  const saveRef=useRef<() => Promise<void>>(async()=>{});
  saveRef.current=async()=>{
    const payload=serializedRef.current;
    if(!validRef.current||editRevision.current===savedRevision.current)return;
    if(inFlight.current){pendingSave.current=true;return}
    const revisionBeingSaved=editRevision.current;
    inFlight.current=true;setSaving(true);
    let savedSuccessfully=false, retryConflict=false;
    try{
      const result=await api<{id:string}>(idRef.current?"/quotations/"+idRef.current:"/quotations",{method:idRef.current?"PUT":"POST",body:payload});
      if(!idRef.current){idRef.current=result.id;setId(result.id);history.replaceState(null,"","/quotations/new/?draft="+result.id)}
      savedRevision.current=revisionBeingSaved;setSaved(new Date().toLocaleTimeString());setError("");conflictRetry.current=false;savedSuccessfully=true;
      if(editRevision.current===revisionBeingSaved)setDirty(false);
    }catch(e){
      // A stale delayed request can race one completed autosave. Retry once only;
      // a continuing conflict is shown rather than creating a request loop.
      retryConflict=e instanceof ApiError&&e.status===409&&!conflictRetry.current;
      if(retryConflict){conflictRetry.current=true;pendingSave.current=true}
      else {pendingSave.current=false;setError(e instanceof Error?e.message:"Your draft could not be saved. Please try again.")}
    }finally{
      inFlight.current=false;setSaving(false);
      if((retryConflict||(savedSuccessfully&&(pendingSave.current||editRevision.current!==savedRevision.current)))&&validRef.current){
        pendingSave.current=false;window.setTimeout(()=>void saveRef.current(),300);
      }else{pendingSave.current=false}
    }
  };
  useEffect(()=>{
    if(!ready||!valid||!dirty)return;
    const timer=window.setTimeout(()=>void saveRef.current(),900);
    return()=>window.clearTimeout(timer);
  },[ready,valid,serialized,retry,dirty]);
  const platforms=useMemo(()=>Array.from(new Set(catalog.map(x=>x.platform))),[catalog]);
  function set<K extends keyof Draft>(key:K,value:Draft[K]){editRevision.current++;setDirty(true);setDraft(d=>({...d,[key]:value}));setError("")}
  if(!ready)return <Shell><div className="card"><h1>Quotation builder</h1><p role={error?"alert":"status"}>{error||"Loading your catalog and defaults…"}</p>{error&&<Link href="/dashboard">Back to overview</Link>}</div></Shell>;
  return <Shell><header className="topbar"><div><div className="eyebrow">Your next collaboration</div><h1 className="title">{id?"Edit quotation":"Create a quotation"}</h1><p className="muted" role="status">{saving?"Saving draft…":dirty?"Saving changes…":saved?"Saved at "+saved:"Drafts save automatically once client, campaign and items are added."}</p></div>{id&&valid&&!saving&&!dirty?<Link className="button" href={"/quotations/view/?id="+id}>Preview & generate →</Link>:<button className="button" disabled>{saving||dirty?"Saving draft…":"Complete draft to preview"}</button>}</header>
    {error&&<div className="error-notice" role="alert">{error}<button type="button" className="button secondary" onClick={()=>{setError("");setRetry(x=>x+1)}}>Retry save</button></div>}
    <div className="builder"><section className="stack">
      <div className="card"><h2>01 · Client & campaign</h2><div className="form-grid">
        <label className="field">Client<select value={draft.clientId} onChange={e=>set("clientId",e.target.value)}><option value="">Choose a client</option>{clients.map(c=><option key={c.id} value={c.id}>{c.company||c.name}</option>)}</select></label>
        <label className="field">Campaign name<input maxLength={180} value={draft.campaignName} onChange={e=>set("campaignName",e.target.value)} placeholder="Your next collaboration"/></label>
        <label className="field">Your reference / PO number (optional)<input maxLength={60} value={draft.reference||""} onChange={e=>set("reference",e.target.value)} placeholder="e.g. PO-2026-014"/></label>
        <label className="field">Issue date<input type="date" value={draft.issueDate} onChange={e=>set("issueDate",e.target.value)}/></label>
        <label className="field">Valid until<input type="date" min={draft.issueDate} value={draft.expiryDate} onChange={e=>set("expiryDate",e.target.value)}/></label>
        <label className="field">Currency<select disabled={draft.items.length+draft.packages.length>0} value={draft.currency} onChange={e=>set("currency",e.target.value)}>{Array.from(new Set([draft.currency,"INR","USD","EUR","GBP","JPY","AED"])).map(c=><option key={c}>{c}</option>)}</select></label>
      </div><div className="inline-actions" style={{marginTop:16}}><button className="button secondary" onClick={()=>setEditor("client")}>＋ Add client here</button><span className="muted">Create and select a client without leaving this draft.</span></div></div>
      <div className="card"><h2>02 · Scope of work</h2><div className="form-grid"><label className="field">Platform<select value={platform} onChange={e=>setPlatform(e.target.value)}><option value="">All platforms</option>{platforms.map(p=><option key={p}>{p}</option>)}</select></label>
        <label className="field">Add deliverable<select value="" onChange={e=>{const d=catalog.find(x=>x.id===e.target.value);if(d)set("items",[...draft.items,{platform:d.platform,name:d.name,quantity:1,unitRate:d.defaultRate}])}}><option value="">Choose a service</option>{catalog.filter(d=>(!platform||d.platform===platform)&&d.currency===draft.currency).map(d=><option key={d.id} value={d.id}>{d.name} · {money(d.defaultRate,d.currency)}</option>)}</select></label></div>
        {draft.items.map((item,i)=><div className="line" key={i}><span>{item.platform} · {item.name}</span><input aria-label={item.name+" quantity"} type="number" min={1} max={10000} value={item.quantity} onChange={e=>set("items",draft.items.map((x,n)=>n===i?{...x,quantity:Number(e.target.value)}:x))}/><input aria-label={item.name+" rate"} type="number" step=".01" min={0} max={10000000} value={item.unitRate} onChange={e=>set("items",draft.items.map((x,n)=>n===i?{...x,unitRate:Number(e.target.value)}:x))}/><button className="button secondary" onClick={()=>set("items",draft.items.filter((_,n)=>n!==i))}>Remove</button></div>)}
        {!draft.items.length&&<p className="muted">No scope added yet. Choose a saved service or create one below.</p>}<button className="button secondary" onClick={()=>setEditor("service")}>＋ Add a new service here</button>
      </div>
      <div className="card"><h2>03 · Reusable packages (optional)</h2>{packages.some(p=>p.currency===draft.currency)?<label className="field">Add package<select value="" onChange={e=>{const p=packages.find(x=>x.id===e.target.value);if(p)set("packages",[...draft.packages,{name:p.name,description:p.description,individualValue:p.individualValue,finalPrice:p.finalPrice}])}}><option value="">Choose a package</option>{packages.filter(p=>p.currency===draft.currency).map(p=><option key={p.id} value={p.id}>{p.name} · {money(p.finalPrice,draft.currency)}</option>)}</select></label>:<p className="muted">No packages in {draft.currency} yet. Skip this step—your individual services are enough to create a quotation.</p>}
        {draft.packages.map((p,i)=><div className="total-row" key={i}><span>{p.name} · {money(p.finalPrice,draft.currency)}</span><button className="button secondary" onClick={()=>set("packages",draft.packages.filter((_,n)=>n!==i))}>Remove</button></div>)}</div>
      <div className="card stack"><h2>04 · The details</h2>{(["paymentTerms","terms","notes"] as const).map((key,i)=><label className="field" key={key}>{["Payment terms","Terms & conditions","Notes"][i]}<textarea maxLength={key==="terms"?12000:4000} value={draft[key]} onChange={e=>set(key,e.target.value)}/></label>)}</div>
    </section><aside className="card pricing-panel"><h2>Your quotation at a glance</h2>
      {(["discountAmount","taxRate","adjustmentAmount"] as const).map((key,i)=><label className="field" key={key}>{["Discount","Tax (%)","Adjustment / custom charge"][i]}<input type="number" step=".01" min={key==="adjustmentAmount"?-10000000:0} max={key==="taxRate"?100:10000000} value={draft[key]} onChange={e=>set(key,Number(e.target.value))}/></label>)}
      {totals?<><div className="total-row"><span>Subtotal</span><b>{money(totals.subtotal,draft.currency)}</b></div><div className="total-row"><span>Discount</span><span>−{money(totals.discount,draft.currency)}</span></div><div className="total-row"><span>Adjustment</span><span>{money(totals.adjustment,draft.currency)}</span></div><div className="total-row"><span>Tax</span><span>{money(totals.tax,draft.currency)}</span></div><div className="total-row grand"><span>Total</span><span>{money(totals.total,draft.currency)}</span></div></>:<p className="muted">Add a client, campaign and at least one item to calculate your total.</p>}
      <p className="muted">Calculated by the server. The same totals appear in your PDF and Excel exports.</p>
    </aside></div>
    {editor&&<EditorDialog title={editor==="client"?"Add a client":"Add a service"} onClose={()=>setEditor(null)}>{editor==="client"?<ClientEditor onCancel={()=>setEditor(null)} onSaved={c=>{setClients(list=>[...list,c]);set("clientId",c.id);setEditor(null)}}/>:<DeliverableEditor currency={draft.currency} onCancel={()=>setEditor(null)} onSaved={d=>{setCatalog(list=>[...list,d]);set("items",[...draft.items,{platform:d.platform,name:d.name,quantity:1,unitRate:d.defaultRate}]);setEditor(null)}}/>}</EditorDialog>}
  </Shell>;
}
