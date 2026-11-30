"use client";
import {useEffect,useRef} from "react";
export function EditorDialog({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>dialog?.close()},[]);
  return <dialog ref={ref} className="editor-dialog" onCancel={onClose} aria-label={title}><header className="topbar"><h2>{title}</h2><button type="button" className="button secondary" onClick={onClose} aria-label="Close editor">Close</button></header>{children}</dialog>;
}
