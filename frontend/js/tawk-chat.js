window.Tawk_API = window.Tawk_API || {};
window.Tawk_LoadStart = window.Tawk_LoadStart || new Date();

(function loadTawkChat() {
  var tawkSrc = "https://embed.tawk.to/6a61f9af8ba7d41d4914be43/1ju7belrk";
  if (document.querySelector('script[src="' + tawkSrc + '"]')) {
    console.log("Tawk loader initialized");
    return;
  }

  console.log("Tawk loader initialized");
  var script = document.createElement("script");
  var firstScript = document.getElementsByTagName("script")[0];
  script.async = true;
  script.src = tawkSrc;
  script.charset = "UTF-8";
  script.setAttribute("crossorigin", "*");
  script.onload = function onTawkLoaded() {
    console.log("Tawk script loaded");
  };
  script.onerror = function onTawkError() {
    console.error("Tawk script failed to load");
  };
  firstScript.parentNode.insertBefore(script, firstScript);
})();
