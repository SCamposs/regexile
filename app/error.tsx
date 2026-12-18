"use client";

import { Button } from "@base-ui/react/button";
import Link from "next/link";

export default function PageError({ retry }: { retry: () => void }) {
  return <main className="missing-page tool-form">
    <p className="breadcrumb">Regexile</p>
    <h1>Unable to display this page</h1>
    <p role="alert">Check your connection and try again. If you were saving, check the latest workspace revision before resubmitting.</p>
    <div className="tool-row"><Button className="action primary" onClick={retry}>Try again</Button><Link className="action" href="/maps">Open catalogue</Link></div>
  </main>;
}
