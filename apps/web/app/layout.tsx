import type {Metadata,Viewport} from "next";
import "./globals.css";
import "./theme.css";
import "./ui.css";
import "./responsive.css";
import {ToastProvider} from "@/components/ToastProvider";
import {ConfirmProvider} from "@/components/ConfirmProvider";
export const metadata:Metadata={
  title:"QuoteVoice",description:"Professional quotations for modern creators",
  applicationName:"QuoteVoice",manifest:"/manifest.webmanifest",
  icons:{icon:[{url:"/favicon.ico",sizes:"any"},{url:"/icons/favicon-32.png",sizes:"32x32",type:"image/png"},{url:"/icons/icon-192.png",sizes:"192x192",type:"image/png"}],apple:[{url:"/apple-touch-icon.png",sizes:"180x180"}]},
  appleWebApp:{capable:true,title:"QuoteVoice",statusBarStyle:"default"},
};
export const viewport:Viewport={themeColor:"#4b21d6",width:"device-width",initialScale:1};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body><ToastProvider><ConfirmProvider>{children}</ConfirmProvider></ToastProvider></body></html>}

