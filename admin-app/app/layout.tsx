import type { Metadata } from "next";
import "./styles.css";
export const metadata: Metadata = { title: "Dignified | Staff Admin", description: "Secure staff workspace for Dignified Media studios." };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
