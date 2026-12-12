import Link from "next/link";

export default function NotFound() {
  return <main className="missing-page tool-form">
    <p className="breadcrumb">Regexile / 404</p>
    <h1>Page not found</h1>
    <p>The guide or filter may have moved. Search the catalogue to find it again.</p>
    <div className="tool-row"><Link className="action primary" href="/maps">Find a filter</Link><Link className="action" href="/builds">Builds &amp; plans</Link></div>
  </main>;
}
