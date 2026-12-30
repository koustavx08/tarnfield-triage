import type { Metadata } from "next";
import { Public_Sans } from "next/font/google";
import "./globals.css";

const font = Public_Sans({ variable: "--font-public-sans", subsets: ["latin"] });
export const metadata: Metadata = { title: { default: "Tarnfield Triage", template: "%s | Tarnfield Triage" }, description: "Agents prepare commercial insurance submissions. Underwriters decide.", robots: { index: false } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={font.variable}><body>{children}</body></html>;
}
