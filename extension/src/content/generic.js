// content/generic.js — portal-generic DSC signing interceptor for Indian Government Portals.
(function () {
  "use strict";

  const KNOWN_PORTALS = {
    // Central Taxation & Corporate
    "incometax.gov.in": { name: "Income Tax e-Filing" },
    "gst.gov.in": { name: "GST Portal" },
    "mca.gov.in": { name: "MCA21 v3" },
    "epfindia.gov.in": { name: "EPFO Unified Portal" },
    "tdscpc.gov.in": { name: "TRACES / TDS" },
    "traces.gov.in": { name: "TRACES" },
    "esic.gov.in": { name: "ESIC Portal" },
    "eoffice.gov.in": { name: "NIC eOffice" },

    // Customs, Trade & Central Procurement
    "icegate.gov.in": { name: "ICEGATE Customs" },
    "dgft.gov.in": { name: "DGFT" },
    "gem.gov.in": { name: "Government e-Marketplace (GeM)" },
    "ireps.gov.in": { name: "Indian Railways IREPS/IRCEP" },
    "eprocure.gov.in": { name: "Central Public Procurement Portal (CPPP)" },
    "etenders.gov.in": { name: "Central e-Procurement Portal" },

    // State Tenders & Portals
    "mahatenders.gov.in": { name: "Maharashtra e-Tenders" },
    "mahagst.gov.in": { name: "Maharashtra GST" },
    "wbtenders.gov.in": { name: "West Bengal e-Tenders" },
    "tntenders.gov.in": { name: "Tamil Nadu e-Tenders" },
    "mptenders.gov.in": { name: "Madhya Pradesh e-Tenders" },
    "jharkhandtenders.gov.in": { name: "Jharkhand e-Tenders" },
    "uktenders.gov.in": { name: "Uttarakhand e-Tenders" },
    "jktenders.gov.in": { name: "Jammu & Kashmir e-Tenders" },
    "hptenders.gov.in": { name: "Himachal Pradesh e-Tenders" },
    "assamtenders.gov.in": { name: "Assam e-Tenders" },
    "tendersodisha.gov.in": { name: "Odisha e-Tenders" },
    "etenders.kerala.gov.in": { name: "Kerala e-Tenders" },
    "apeprocurement.gov.in": { name: "Andhra Pradesh e-Procurement" },
    "tender.telangana.gov.in": { name: "Telangana e-Procurement" },
    "etender.up.nic.in": { name: "Uttar Pradesh e-Tenders" },
    "etenders.hry.nic.in": { name: "Haryana e-Tenders" },
    "govtprocurement.delhi.gov.in": { name: "Delhi Government Procurement" },
    "kppp.karnataka.gov.in": { name: "Karnataka Public Procurement (KPPP)" },
    "eproc.karnataka.gov.in": { name: "Karnataka e-Procurement" },
    "eproc.rajasthan.gov.in": { name: "Rajasthan e-Procurement" },
    "eproc2.bihar.gov.in": { name: "Bihar e-Procurement" },
    "eproc.punjab.gov.in": { name: "Punjab e-Procurement" },

    // Approved e-Tender platforms
    "tenderwizard.com": { name: "TenderWizard" },
    "tenderwizard.in": { name: "TenderWizard" },
    "nprocure.com": { name: "nProcure Gujarat" }
  };

  const SIGN_TRIGGERS = [
    "sign with dsc",
    "dsc sign",
    "sign using dsc",
    "sign with digital signature",
    "verify with dsc",
    "verify using dsc",
    "sign & submit",
    "sign and submit",
    "digitally sign",
    "digital signature",
    "sign with token",
    "sign token",
    "proceed to sign",
    "proceed with dsc",
    "register dsc",
    "sign pdf",
    "dsc login",
    "login with dsc"
  ];

  function detectPortal(host) {
    if (!host) return null;
    host = host.toLowerCase();
    for (const key of Object.keys(KNOWN_PORTALS)) {
      if (host === key || host.endsWith("." + key)) return key;
    }
    // Dynamic matching for any official Indian government domain (.gov.in or .nic.in)
    if (host.endsWith(".gov.in") || host.endsWith(".nic.in")) {
      return host;
    }
    return null;
  }

  const PORTAL = detectPortal(location.host);
  if (!PORTAL) return;

  function uuid() {
    try {
      return crypto.randomUUID();
    } catch (_) {
      return "vk-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    }
  }

  function isBase64(str) {
    if (typeof str !== "string" || !str || str.length % 4 !== 0) return false;
    return /^[A-Za-z0-9+/]+={0,2}$/.test(str);
  }

  function sendNative(payload) {
    return new Promise((resolve) =>
      chrome.runtime.sendMessage({ type: "nativeRequest", payload }, resolve)
    );
  }

  function extractFromObject(obj) {
    let target = obj;
    if (obj.data && typeof obj.data === "object") target = obj.data;
    if (obj.payload && typeof obj.payload === "object") target = obj.payload;

    if (
      Object.prototype.hasOwnProperty.call(obj, "encryptedRequest") ||
      Object.prototype.hasOwnProperty.call(target, "encryptedRequest")
    ) {
      const encryptionKeyId = target.encryptionKeyId ?? obj.encryptionKeyId ?? null;
      return {
        data: "",
        hashAlg: "SHA256",
        signAlg: "RSA",
        alreadyHashed: false,
        pkcs7: false,
        certCN: null,
        encryptedEnvelope: true,
        encryptionKeyId: encryptionKeyId != null ? String(encryptionKeyId) : null
      };
    }

    const rawData =
      target.data ??
      target.signData ??
      target.dataToSign ??
      target.content ??
      target.file ??
      target.hash ??
      target.digest ??
      target.xml ??
      "";

    const rawDataStr = typeof rawData === "string" ? rawData : JSON.stringify(rawData);
    const isDigest = !!(target.hash || target.digest || target.alreadyHashed);
    const hashAlg = (target.hashAlg || target.hashAlgorithm || target.digestAlgorithm || "SHA256").toUpperCase();
    const signAlg = (target.signAlg || target.keyType || "RSA").toUpperCase();
    const pkcs7 = !!(target.pkcs7 || target.includeChain || target.type === "pdf" || target.action === "signpdf");
    const certCN = target.certCN || target.commonName || target.alias || null;
    const data = isBase64(rawDataStr) ? rawDataStr : btoa(unescape(encodeURIComponent(rawDataStr)));

    return { data, hashAlg, signAlg, alreadyHashed: isDigest, pkcs7, certCN };
  }

  function parseSigningPayload(rawBody) {
    if (rawBody && typeof rawBody === "object") {
      return extractFromObject(rawBody);
    }
    const str = String(rawBody || "").trim();
    if (!str) {
      return { data: "", hashAlg: "SHA256", signAlg: "RSA", alreadyHashed: false, pkcs7: false, certCN: null };
    }

    if ((str.startsWith("{") && str.endsWith("}")) || (str.startsWith("[") && str.endsWith("]"))) {
      try {
        const obj = JSON.parse(str);
        return extractFromObject(obj);
      } catch (_) {}
    }

    if (str.includes("=") && (str.includes("&") || str.startsWith("data=") || str.startsWith("action="))) {
      try {
        const params = new URLSearchParams(str);
        const extracted = params.get("data") || params.get("signData") || params.get("dataToSign");
        if (extracted) {
          return {
            data: isBase64(extracted) ? extracted : btoa(unescape(encodeURIComponent(extracted))),
            hashAlg: (params.get("hashAlg") || "SHA256").toUpperCase(),
            signAlg: (params.get("signAlg") || "RSA").toUpperCase(),
            alreadyHashed: params.get("alreadyHashed") === "true",
            pkcs7: params.get("pkcs7") === "true" || params.get("type") === "pdf",
            certCN: params.get("certCN") || null
          };
        }
      } catch (_) {}
    }

    return {
      data: isBase64(str) ? str : btoa(unescape(encodeURIComponent(str))),
      hashAlg: "SHA256",
      signAlg: "RSA",
      alreadyHashed: false,
      pkcs7: false,
      certCN: null
    };
  }

  // Inject main-world network interceptor into the page DOM
  function injectMainWorldInterceptor() {
    try {
      const script = document.createElement("script");
      script.src = chrome.runtime.getURL("src/content/interceptor-main.js");
      script.onload = function () {
        this.remove();
        syncEmBridgeFallback();
      };
      (document.head || document.documentElement).appendChild(script);
    } catch (e) {
      console.warn("[VyomKunji] could not inject main-world interceptor", e);
    }
  }

  function syncEmBridgeFallback() {
    try {
      Promise.resolve(chrome.storage.local.get("emBridgeFallback"))
        .then((stored) => {
          window.postMessage(
            {
              source: "signer-config",
              emBridgeFallback: !!(stored && stored.emBridgeFallback)
            },
            location.origin
          );
        })
        .catch(() => {});
    } catch (_) {}
  }

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.emBridgeFallback) {
        window.postMessage(
          {
            source: "signer-config",
            emBridgeFallback: !!changes.emBridgeFallback.newValue
          },
          location.origin
        );
      }
    });
  } catch (_) {}

  // Bridge messages from the page's main-world interceptor to the background native host
  window.addEventListener("message", async (ev) => {
    if (ev.source !== window || ev.origin !== location.origin || !ev.data) return;
    if (ev.data.source === "signer-page-trace") {
      if (ev.data.kind === "routed-via-embridge") {
        sendNative({ id: uuid(), type: "emBridgeActive", portal: PORTAL }).catch(() => {});
      }
      try {
        const stored = await chrome.storage.local.get("interceptTrace");
        const list = Array.isArray(stored.interceptTrace) ? stored.interceptTrace : [];
        list.unshift({
          at: ev.data.at,
          portal: ev.data.portal,
          transport: ev.data.transport,
          kind: ev.data.kind,
          url: ev.data.url,
          body: ev.data.body
        });
        if (list.length > 25) list.length = 25;
        await chrome.storage.local.set({ interceptTrace: list });
      } catch (_) {}
      return;
    }
    if (ev.data.source !== "signer-page-request") return;

    const { id, action, body } = ev.data;

    // 1. Certificate enumeration request from the portal
    if (action === "listTokens") {
      const resp = await sendNative({ id: id || uuid(), type: "listTokens" });
      const tokenList = (resp && Array.isArray(resp.tokens)) ? resp.tokens : [];
      const certificates = [];
      for (const t of tokenList) {
        for (const c of (t.certs || [])) {
          certificates.push({
            alias: c.cn || c.subject || c.id || "DSC",
            commonName: c.cn || "",
            CommonName: c.cn || "",
            serialNumber: c.serial || "",
            SerialNumber: c.serial || "",
            serial: c.serial || "",
            subject: c.subject || ("CN=" + (c.cn || "")),
            issuer: c.issuer || "",
            Issuer: c.issuer || "",
            notBefore: c.notBefore || "",
            notAfter: c.notAfter || "",
            ValidFrom: c.notBefore || "",
            ValidTo: c.notAfter || "",
            certificate: c.der || "",
            cert: c.der || "",
            Cert: c.der || ""
          });
        }
      }
      window.postMessage(
        {
          source: "signer-content-response",
          id: id,
          ok: true,
          certificates: certificates
        },
        location.origin
      );
      return;
    }

    // 2. Signing request from the portal
    let defaultCert = null;
    try {
      const stored = await Promise.resolve(chrome.storage.local.get("defaultCertCN"));
      defaultCert = (stored && stored.defaultCertCN) || null;
    } catch (_) {}

    const parsed = parseSigningPayload(body);
    if (parsed.encryptedEnvelope) {
      const keyNote = parsed.encryptionKeyId ? ` (encryptionKeyId: ${parsed.encryptionKeyId})` : "";
      window.postMessage(
        {
          source: "signer-content-response",
          id: id,
          ok: false,
          signature: "",
          pkcs7: "",
          chain: [],
          cert: "",
          error: {
            code: "ENCRYPTED_EMBRIDGE_ENVELOPE",
            encryptionKeyId: parsed.encryptionKeyId,
            message:
              `Encrypted emBridge request envelope${keyNote} cannot be decrypted without emBridge's proprietary AES key mapping.`
          }
        },
        location.origin
      );
      return;
    }
    if (!parsed.data) {
      window.postMessage(
        {
          source: "signer-content-response",
          id: id,
          ok: false,
          signature: "",
          pkcs7: "",
          chain: [],
          cert: "",
          error: { code: "EMPTY_DATA", message: "No data to sign" }
        },
        location.origin
      );
      return;
    }
    const req = {
      id: id || uuid(),
      type: "sign",
      portal: PORTAL,
      payload: {
        data: parsed.data,
        hashAlg: parsed.hashAlg || "SHA256",
        signAlg: parsed.signAlg || "RSA",
        alreadyHashed: !!parsed.alreadyHashed,
        pkcs7: !!parsed.pkcs7,
        certCN: parsed.certCN || defaultCert
      }
    };

    const resp = await sendNative(req);
    window.postMessage(
      {
        source: "signer-content-response",
        id: id,
        ok: !!(resp && resp.ok),
        signature: (resp && resp.signature) || "",
        pkcs7: (resp && resp.pkcs7) || "",
        chain: (resp && resp.chain) || [],
        cert: (resp && resp.cert) || "",
        error: resp && resp.error
      },
      location.origin
    );
  });

  function findSignButtons() {
    const els = Array.from(
      document.querySelectorAll(
        "button, a, input[type=button], input[type=submit], [role=button], .btn-sign-dsc, [data-action='sign']"
      )
    );
    return els.filter((el) => {
      const t = ((el.innerText || el.value || el.title || el.id || el.className || "") + "").toLowerCase();
      return SIGN_TRIGGERS.some((tr) => t.includes(tr));
    });
  }

  const SIGN_DATA_SELECTOR =
    "[data-sign-data], #signData, input[name='signData'], textarea[name='signData'], #signXML, input[name='signXML'], #digest, [data-digest], #signatureData";

  async function handleSignClick() {
    const dataEl = document.querySelector(SIGN_DATA_SELECTOR);
    const rawData = dataEl
      ? dataEl.value || dataEl.getAttribute("data-sign-data") || dataEl.getAttribute("data-digest") || ""
      : "";
    if (!rawData) return;

    let certCN = null;
    try {
      const stored = await Promise.resolve(chrome.storage.local.get("defaultCertCN"));
      certCN = (stored && stored.defaultCertCN) || null;
    } catch (_) {}

    const parsed = parseSigningPayload(rawData);
    const req = {
      id: uuid(),
      type: "sign",
      portal: PORTAL,
      payload: {
        data: parsed.data,
        hashAlg: parsed.hashAlg || "SHA256",
        signAlg: parsed.signAlg || "RSA",
        alreadyHashed: parsed.alreadyHashed,
        pkcs7: parsed.pkcs7,
        certCN: parsed.certCN || certCN
      }
    };

    const resp = await sendNative(req);
    if (!resp || !resp.ok) {
      alert("VyomKunji: signing failed - " + (resp && resp.error ? resp.error.message : "unknown"));
      return;
    }

    const sigField = document.querySelector(
      "#signature, input[name='signature'], [data-signature], #signedData, input[name='signedData'], input[name='pkcs7'], #pkcs7Signature, #signDataOutput"
    );
    if (sigField) {
      const sigVal = resp.signature || resp.pkcs7 || "";
      if (["INPUT", "TEXTAREA"].includes(sigField.tagName)) {
        sigField.value = sigVal;
        sigField.dispatchEvent(new Event("input", { bubbles: true }));
        sigField.dispatchEvent(new Event("change", { bubbles: true }));
      } else {
        sigField.setAttribute("data-signature", sigVal);
      }
    }

    window.dispatchEvent(new CustomEvent("signer:signed", { detail: resp }));
    window.dispatchEvent(new CustomEvent("vyomkunji:signed", { detail: resp }));
    console.log("[VyomKunji] signed via " + PORTAL, resp.signedAt);
  }

  function attach() {
    if (!document.querySelector(SIGN_DATA_SELECTOR)) return;
    findSignButtons().forEach((btn) => {
      if (btn.dataset.signerAttached) return;
      btn.dataset.signerAttached = "1";
      btn.addEventListener(
        "click",
        (ev) => {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          handleSignClick();
        },
        true
      );
    });
  }

  injectMainWorldInterceptor();
  new MutationObserver(attach).observe(document.documentElement, { childList: true, subtree: true });
  attach();
  console.log("[VyomKunji] generic content script active on " + PORTAL);
})();
