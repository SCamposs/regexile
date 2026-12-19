import Image from "next/image";
import brand from "../brand.json";

const { lockup } = brand;

export function Logo() {
  return (
    <Image className="brand-logo" src={`/brand/${lockup.file}`} alt="Regexile"
      width={Math.round(lockup.width)} height={lockup.height} loading="eager" />
  );
}
