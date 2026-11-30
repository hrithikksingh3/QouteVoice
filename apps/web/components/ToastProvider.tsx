"use client";
import {createContext,useCallback,useContext,useState} from "react";

type Tone="success"|"error"|"info";
type Toast={id:number;message:string;tone:Tone};
const ToastContext=createContext<{toast:(message:string,tone?:Tone)=>void}>({toast:()=>undefined});

export function ToastProvider({children}:{children:React.ReactNode}){
 const [toasts,setToasts]=useState<Toast[]>([]);
 const toast=useCallback((message:string,tone:Tone="success")=>{
   const id=Date.now()+Math.floor(Math.random()*1000);setToasts(items=>[...items,{id,message,tone}]);
   window.setTimeout(()=>setToasts(items=>items.filter(item=>item.id!==id)),4500);
 },[]);
 return <ToastContext.Provider value={{toast}}>{children}<div className="toast-stack" aria-live="polite" aria-atomic="true">{toasts.map(item=><div key={item.id} className={'toast '+item.tone} role={item.tone==='error'?'alert':'status'}><span>{item.tone==='success'?'✓':item.tone==='error'?'!':'i'}</span><p>{item.message}</p><button type="button" aria-label="Dismiss notification" onClick={()=>setToasts(items=>items.filter(toast=>toast.id!==item.id))}>×</button></div>)}</div></ToastContext.Provider>;
}
export const useToast=()=>useContext(ToastContext);
