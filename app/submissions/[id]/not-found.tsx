import Link from "next/link";
import { Shell } from "@/components/shell";
import { buttonClass, PageHead } from "@/components/ui";

export default function NotFound() {
  return <Shell><PageHead title="We could not find that submission">Check the number, or find it in your work list.</PageHead><Link href="/" className={buttonClass("main")}>Go to your work</Link></Shell>;
}
