import Script from "next/script";

/**
 * Widget de chat en direct Tawk.to chargé en lazyOnload pour préserver les performances initiales.
 */
export default function TawkWidget() {
  return (
    <Script id="tawk-to-widget" strategy="lazyOnload">
      {`var Tawk_API=Tawk_API||{}, Tawk_LoadStart=new Date(); (function(){ var s1=document.createElement("script"),s0=document.getElementsByTagName("script")[0]; s1.async=true; s1.src='https://embed.tawk.to/6729e1794304e3196add5688/1ibtphh0t'; s1.charset='UTF-8'; s1.setAttribute('crossorigin','*'); s0.parentNode.insertBefore(s1,s0); })();`}
    </Script>
  );
}
