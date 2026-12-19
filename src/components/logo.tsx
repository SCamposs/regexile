import Image from "next/image";

export function Logo() {
  return (
    <Image className="brand-logo" src="/brand/regexile-lockup.svg" alt="Regexile"
      width={480} height={104} loading="eager" />
  );
}
