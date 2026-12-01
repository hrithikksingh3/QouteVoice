import "./globals.css";
import "./theme.css";
import "./ui.css";
import {ToastProvider} from "@/components/ToastProvider";
export const metadata={title:"QuoteVoice",description:"Professional quotations for modern creators"};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body><ToastProvider>{children}</ToastProvider></body></html>}

