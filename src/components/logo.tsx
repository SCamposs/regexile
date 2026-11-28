import Image from "next/image";

export function Logo() {
  return (
    <span className="brand-logo">
      <Image src="/logo-dark-mode-gold.png" alt="Regexile" width={145} height={109} priority />
    </span>
  );
}
