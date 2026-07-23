var Tawk_API = window.Tawk_API = window.Tawk_API || {};
var Tawk_LoadStart = window.Tawk_LoadStart = window.Tawk_LoadStart || new Date();

(function loadTawkChat() {
  var tawkSrc = "https://embed.tawk.to/6a61f9af8ba7d41d4914be43/1ju7belrk";
  var directChatUrl = "https://tawk.to/chat/6a61f9af8ba7d41d4914be43/1ju7belrk";
  var currentScript = document.currentScript;

  function hasWidgetFrame() {
    return Boolean(document.querySelector('iframe[src*="tawk.to"], iframe[src*="tawk.link"], iframe[title*="chat" i]'));
  }

  function showFallbackButton() {
    if (hasWidgetFrame() || document.querySelector("[data-tawk-fallback]")) return;
    var style = document.createElement("style");
    style.textContent = ".tawk-fallback-chat{position:fixed;right:18px;bottom:18px;z-index:2147483000;display:inline-flex;align-items:center;justify-content:center;min-height:52px;padding:0 18px;border-radius:999px;background:#078342;color:#fff;font:800 15px/1.1 system-ui,-apple-system,Segoe UI,sans-serif;text-decoration:none;box-shadow:0 14px 34px rgba(7,131,66,.28)}.tawk-fallback-chat:hover{background:#045f31}";
    document.head.appendChild(style);
    var link = document.createElement("a");
    link.href = directChatUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = "tawk-fallback-chat";
    link.dataset.tawkFallback = "true";
    link.textContent = "Chat with us";
    document.body.appendChild(link);
    console.warn("Tawk widget did not render; fallback chat button shown");
  }

  Tawk_API.onLoad = function onTawkApiLoaded() {
    console.log("Tawk script loaded");
  };

  if (document.querySelector('script[src="' + tawkSrc + '"]')) {
    console.log("Tawk loader initialized");
    window.setTimeout(showFallbackButton, 8000);
    return;
  }

  console.log("Tawk loader initialized");
  var script = document.createElement("script");
  var firstScript = currentScript || document.getElementsByTagName("script")[0];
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
  firstScript.parentNode.insertBefore(script, firstScript.nextSibling);
  window.setTimeout(showFallbackButton, 10000);
})();
