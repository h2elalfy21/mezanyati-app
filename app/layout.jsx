import './globals.css';
export const metadata={title:'ميزانيتي | إدارة أموالك',description:'ميزانية شخصية ذكية وآمنة'};
const themeInit=`(()=>{try{const t=localStorage.getItem("mezanyati-theme");document.documentElement.dataset.theme=(t==="light"||t==="dark")?t:(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark")}catch{}})()`;
export default function RootLayout({children}){return <html lang="ar" dir="rtl" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeInit}}/></head><body>{children}</body></html>}