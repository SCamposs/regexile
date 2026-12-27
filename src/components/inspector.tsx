"use client";

import Image from "next/image";
import { Button } from "@base-ui/react/button";
import { X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

export function Inspector({title,trigger,children,image,renderTrigger}:{
  title:ReactNode; trigger:ReactNode; renderTrigger?:(open:()=>void)=>ReactNode; children:ReactNode; image?:{src:string;alt:string};
}) {
  const dialogId = useId();
  const label = useId();
  const [opened,setOpened] = useState(false);
  function open() {
    setOpened(true);
    const dialog = document.getElementById(dialogId);
    if (dialog instanceof HTMLDialogElement) dialog.showModal();
  }
  return <>
    {renderTrigger ? renderTrigger(open) :
      <Button type="button" className="action inspect" aria-haspopup="dialog" onClick={open}>{trigger}</Button>}
    <dialog id={dialogId} className="inspector" aria-labelledby={label} onClick={e=>{
      if(e.target===e.currentTarget) e.currentTarget.close();
    }}>
      <div>
        <header className="tool-row">
          {image && <Image src={image.src} alt={image.alt} width={40} height={40}/>}
          <h2 id={label}>{title}</h2>
          <Button type="button" className="action" onClick={event=>event.currentTarget.closest("dialog")?.close()} aria-label="Close details"><X size={18} aria-hidden="true"/></Button>
        </header>
        <div className="inspector-body">{opened && children}</div>
      </div>
    </dialog>
  </>;
}
