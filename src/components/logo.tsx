import Image from "next/image";

export function Logo() {
  return (
    <Image className="brand-logo" src="/brand/regexile-lockup-v1.svg" alt="Regexile"
      width={463} height={112} loading="eager" />
  );
}
