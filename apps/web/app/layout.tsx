import "./globals.css";
import "./theme.css";
import "./ui.css";
import {ToastProvider} from "@/components/ToastProvider";
import {ConfirmProvider} from "@/components/ConfirmProvider";
export const metadata={title:"QuoteVoice",description:"Professional quotations for modern creators"};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body><ToastProvider><ConfirmProvider>{children}</ConfirmProvider></ToastProvider></body></html>}

