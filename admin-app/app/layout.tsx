import type { Metadata } from "next";
import "./styles.css";
export const metadata: Metadata = { title: "Dignified | Staff Admin", description: "Unified staff workspace for Dignified Media and TDI." };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
