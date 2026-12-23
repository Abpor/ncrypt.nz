// Every analytics and chat tag for ncrypt.nz, in one place. Each public page loads this file.
// All ids are public by design (they sit in page source).
(function () {
  function add(src, attrs) {
    var s = document.createElement("script");
    s.async = true;
    s.src = src;
    for (var name in attrs) s.setAttribute(name, attrs[name]);
    document.head.appendChild(s);
  }

  // VisitorTracking (third party, kept as a backup to Umami). Lithotraq has its own property.
  var vtId = location.pathname.indexOf("/lithotraq/") === 0
    ? "95bbc88b-808f-4e88-89bb-267deb713c5c"
    : "d4232a2c-7f94-4ef8-9172-511d931576b1";
  window.init_tracer = function () {
    try {
      if (typeof window.Tracer !== "function") return;
      new window.Tracer({ websiteId: vtId, async: true, debug: false });
    } catch (e) { /* optional analytics must not break the page */ }
  };
  add("https://app.visitortracking.com/assets/js/tracer.js");

  // Microsoft Clarity
  window.clarity = window.clarity || function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
  add("https://www.clarity.ms/tag/so1x1u75w3");

  // Umami. Returning-visitor id: a random id kept in localStorage and handed to Umami before it starts.
  try {
    var id = localStorage.getItem("nc_vid");
    if (!id) { id = crypto.randomUUID(); localStorage.setItem("nc_vid", id); }
    window.umamiConfig = { distinctId: id };
  } catch (e) { /* storage blocked */ }
  add("https://stats.ncrypt.nz/script.js", {
    "data-website-id": "b57fa803-44c8-41d0-add6-021f58e23f8b",
    "data-domains": "ncrypt.nz"
  });

  // AnyChat
  add("https://api.anychat.one/widget2/load?id=914946a8-0f6a-3532-ad1b-7dcae9e83a78&r=" + encodeURIComponent(location.href),
    { id: "anw2-sdk-qEZJkWoPMjWtG33K6eg6eA" });
})();
