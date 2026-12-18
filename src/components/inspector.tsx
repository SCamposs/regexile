"use client";

import Image from "next/image";
import { Button } from "@base-ui/react/button";
import { X } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";

export function Inspector({title,trigger,children,image}:{
  title:string; trigger:ReactNode; children:ReactNode; image?:{src:string;alt:string};
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const label = useId();
  const [opened,setOpened] = useState(false);
  return <>
    <Button type="button" className="action inspect" aria-haspopup="dialog" onClick={()=>{
      setOpened(true);
      dialog.current?.showModal();
    }}>{trigger}</Button>
    <dialog ref={dialog} className="inspector" aria-labelledby={label} onClick={e=>{
      if(e.target===e.currentTarget) dialog.current?.close();
    }}>
      <div>
        <header className="tool-row">
          {image && <Image src={image.src} alt={image.alt} width={40} height={40}/>}
          <h2 id={label}>{title}</h2>
          <Button type="button" className="action" onClick={()=>dialog.current?.close()} aria-label="Close details"><X size={18} aria-hidden="true"/></Button>
        </header>
        <div className="inspector-body">{opened && children}</div>
      </div>
    </dialog>
  </>;
}
