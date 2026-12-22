// interceptor-main.js — Injected into the page's MAIN execution world to intercept
// localhost/emSigner/emBridge/CrisSigner requests from portal scripts.
(function () {
  "use strict";

  if (window.__signer_injected) return;
  window.__signer_injected = true;

  let emBridgeFallback = false;
  window.addEventListener("message", (ev) => {
    if (ev.source !== window || ev.origin !== window.location.origin) return;
    if (ev.data && ev.data.source === "signer-config") {
      emBridgeFallback = !!ev.data.emBridgeFallback;
    }
  });

  function isSignerUrl(url) {
    if (!url) return false;
    const str = String(url).toLowerCase();
    return (
      str.includes("://127.0.0.1") ||
      str.includes("://localhost") ||
      str.includes("://localhost.emudhra.com") ||
      str.includes("://[::1]")
    );
  }

  function parseEmBridgeEncryptedEnvelope(body) {
    if (!body || typeof body !== "string") return null;
    const trimmed = body.trim();
    if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === "object" && Object.prototype.hasOwnProperty.call(obj, "encryptedRequest")) {
        return {
          encryptedRequest: obj.encryptedRequest,
          encryptionKeyId: obj.encryptionKeyId != null ? String(obj.encryptionKeyId) : null
        };
      }
    } catch (_) {}
    return null;
  }

  function isHealthUrl(url, body) {
    const str = String(url || "").toLowerCase();
    const compactBody = String(body || "").toLowerCase().replace(/\s+/g, "");
    const path = str.split("?")[0].replace(/^(https?|ws|wss):\/\/[^/]+/i, "").toLowerCase();
    if (
      path === "" ||
      path === "/" ||
      path === "/isalive" ||
      path === "/check" ||
      path === "/ping" ||
      path === "/version" ||
      path === "/status" ||
      path === "/checkservice" ||
      path.endsWith("/isalive") ||
      path.endsWith("/check") ||
      path.endsWith("/status") ||
      path.endsWith("/checkservice")
    ) {
      return true;
    }
    if (path.includes("version") && !path.includes("sign")) {
      return true;
    }
    if (
      compactBody.includes('"action":"check"') ||
      compactBody.includes('"action":"isalive"') ||
      compactBody.includes('"action":"version"') ||
      compactBody.includes("emsigneraction=isalive") ||
      compactBody.includes("emsigneraction=check") ||
      compactBody.includes("action=isalive") ||
      compactBody.includes("action=check")
    ) {
      return true;
    }
    return false;
  }

  function isCertListUrl(url, body) {
    const str = String(url || "").toLowerCase();
    const compactBody = String(body || "").toLowerCase().replace(/\s+/g, "");
    return (
      str.includes("getcertificates") ||
      str.includes("getcertificate") ||
      str.includes("getcertlist") ||
      str.includes("dsc/getcert") ||
      str.includes("listtoken") ||
      str.includes("gettokens") ||
      str.includes("gettokenlist") ||
      str.includes("certlist") ||
      str.includes("getdetails") ||
      str.includes("dscdetails") ||
      str.includes("listcertificates") ||
      str.includes("listcertificate") ||
      str.includes("fetchcertificates") ||
      compactBody.includes('"action":"getcertificates"') ||
      compactBody.includes('"action":"getcert"') ||
      compactBody.includes('"action":"getcertlist"') ||
      compactBody.includes('"action":"listtokens"') ||
      compactBody.includes('"action":"gettokens"') ||
      compactBody.includes('"action":"getdetails"') ||
      compactBody.includes('"type":"getcertificates"') ||
      compactBody.includes('"command":"getcertificates"') ||
      compactBody.includes('"emsigneraction":"getcert"') ||
      compactBody.includes('"emsigneraction":"getcertificates"') ||
      compactBody.includes("emsigneraction=getcert") ||
      compactBody.includes("action=getcertificates") ||
      compactBody.includes("action=getcert") ||
      compactBody.includes("action=listtokens") ||
      compactBody.includes("action=gettokens") ||
      compactBody.includes("action=getdetails")
    );
  }

  function requestFromContent(action, url, body) {
    const id = "req-" + Math.random().toString(36).substring(2) + Date.now().toString(36);
    return new Promise((resolve) => {
      function onMessage(ev) {
        if (!ev.data || ev.data.source !== "signer-content-response" || ev.data.id !== id) return;
        if (ev.source !== window || ev.origin !== window.location.origin) return;
        window.removeEventListener("message", onMessage);
        resolve(ev.data);
      }
      window.addEventListener("message", onMessage);
      window.postMessage(
        {
          source: "signer-page-request",
          id: id,
          action: action || "sign",
          portal: window.location.host,
          url: String(url),
          body: body ? String(body) : ""
        },
        window.location.origin
      );
    });
  }

  function traceLocal(transport, kind, url, body) {
    try {
      window.postMessage(
        {
          source: "signer-page-trace",
          portal: window.location.host,
          transport: transport,
          kind: kind,
          url: String(url || ""),
          body: String(body || "").slice(0, 300),
          at: new Date().toISOString()
        },
        window.location.origin
      );
    } catch (_) {}
  }

  async function handleSignerRequest(url, body, transport) {
    if (isHealthUrl(url, body)) {
      traceLocal(transport || "http", "health", url, body);
      console.log("[VyomKunji Main-World] Responded to health check on", url);
      return {
        status: "success",
        status_code: 200,
        version: "2.6",
        service: "emSigner",
        message: "Service Running"
      };
    }

    if (isCertListUrl(url, body)) {
      traceLocal(transport || "http", "listTokens", url, body);
      console.log("[VyomKunji Main-World] Intercepted certificate list query on", url);
      const resp = await requestFromContent("listTokens", url, body);
      const certList = (resp && Array.isArray(resp.certificates)) ? resp.certificates : [];
      const primary = certList[0] || {};
      return {
        status: "success",
        status_code: 200,
        certificates: certList,
        data: certList,
        certificate: primary.certificate || primary.cert || "",
        cert: primary.certificate || primary.cert || ""
      };
    }

    if (!body || !String(body).trim()) {
      traceLocal(transport || "http", "empty-sign-ignored", url, body);
      return {
        status: "failed",
        status_code: 400,
        errorMessage: "No signing payload provided",
        error: "No signing payload provided"
      };
    }

    const encryptedEnvelope = parseEmBridgeEncryptedEnvelope(String(body));
    if (encryptedEnvelope) {
      if (emBridgeFallback && transport !== "ws") {
        traceLocal(transport || "http", "routed-via-embridge", url, body);
        console.log("[VyomKunji Main-World] Passing encrypted emBridge envelope through to local emBridge on", url);
        return { __vk_passthrough: true };
      }
      traceLocal(transport || "http", "encrypted-embridge-envelope", url, body);
      const keyNote = encryptedEnvelope.encryptionKeyId
        ? ` (encryptionKeyId: ${encryptedEnvelope.encryptionKeyId})`
        : "";
      const msg =
        `Portal sent an encrypted emBridge envelope${keyNote} on ${url}. ` +
        "VyomKunji does not include emBridge's proprietary encryptionKeyId-to-AES-key dictionary.";
      console.warn("[VyomKunji Main-World]", msg);
      return {
        status: "failed",
        status_code: 422,
        errorCode: "ENCRYPTED_EMBRIDGE_ENVELOPE",
        encryptionKeyId: encryptedEnvelope.encryptionKeyId,
        errorMessage: msg,
        error: msg
      };
    }

    traceLocal(transport || "http", "sign", url, body);

    console.log("[VyomKunji Main-World] Intercepted signing request on", url);
    const resp = await requestFromContent("sign", url, body);
    if (resp && resp.ok) {
      const sig = resp.signature || resp.pkcs7 || "";
      const cert = resp.cert || "";
      return {
        status: "success",
        status_code: 200,
        signature: sig,
        signData: sig,
        sign: sig,
        signedData: sig,
        pkcs7: resp.pkcs7 || sig,
        cert: cert,
        certificate: cert,
        chain: resp.chain || [],
        data: {
          signature: sig,
          signData: sig,
          certificate: cert,
          cert: cert
        }
      };
    }

    return {
      status: "failed",
      status_code: 500,
      errorMessage: (resp && resp.error && resp.error.message) || "Signing rejected or failed",
      error: (resp && resp.error && resp.error.message) || "Signing rejected or failed"
    };
  }

  // 1. Monkeypatch window.fetch
  const origFetch = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === "string" ? input : (input && input.url ? input.url : "");
    if (isSignerUrl(url)) {
      let body = init && init.body ? init.body : "";
      if (!body && typeof Request !== "undefined" && input instanceof Request) {
        try {
          body = await input.clone().text();
        } catch (_) {}
      }
      const payload = await handleSignerRequest(url, body, "fetch");
      if (payload && payload.__vk_passthrough) {
        return origFetch.apply(this, arguments);
      }
      const statusCode = payload.status === "success" ? 200 : (payload.status_code || 500);
      return new Response(JSON.stringify(payload), {
        status: statusCode,
        headers: { "Content-Type": "application/json" }
      });
    }
    return origFetch.apply(this, arguments);
  };

  // 2. Monkeypatch window.XMLHttpRequest
  const OrigXHR = window.XMLHttpRequest;
  function SignerXHR() {
    const xhr = new OrigXHR();
    let targetUrl = "";
    let isIntercepted = false;

    const origOpen = xhr.open;
    xhr.open = function (method, url) {
      targetUrl = url;
      if (isSignerUrl(url)) {
        isIntercepted = true;
      }
      return origOpen.apply(xhr, arguments);
    };

    const origSend = xhr.send;
    xhr.send = function (body) {
      if (isIntercepted) {
        if (emBridgeFallback && parseEmBridgeEncryptedEnvelope(String(body || ""))) {
          traceLocal("xhr", "routed-via-embridge", targetUrl, body);
          return origSend.apply(xhr, arguments);
        }
        handleSignerRequest(targetUrl, body, "xhr").then((respData) => {
          const text = JSON.stringify(respData);
          const statusCode = respData.status === "success" ? 200 : (respData.status_code || 500);

          Object.defineProperty(xhr, "readyState", { value: 4, writable: true });
          Object.defineProperty(xhr, "status", { value: statusCode, writable: true });
          Object.defineProperty(xhr, "statusText", { value: statusCode === 200 ? "OK" : "Error", writable: true });
          Object.defineProperty(xhr, "responseText", { value: text, writable: true });
          Object.defineProperty(xhr, "response", {
            value: xhr.responseType === "json" ? respData : text,
            writable: true
          });

          if (typeof xhr.onreadystatechange === "function") xhr.onreadystatechange();
          if (typeof xhr.onload === "function") xhr.onload();
          xhr.dispatchEvent(new Event("readystatechange"));
          xhr.dispatchEvent(new Event("load"));
        });
        return;
      }
      return origSend.apply(xhr, arguments);
    };

    return xhr;
  }
  SignerXHR.prototype = OrigXHR.prototype;
  window.XMLHttpRequest = SignerXHR;

  // 3. Monkeypatch window.WebSocket
  const OrigWebSocket = window.WebSocket;
  function SignerWebSocket(url, protocols) {
    if (isSignerUrl(url)) {
      console.log("[VyomKunji Main-World] Intercepted WebSocket to", url);
      const ws = new EventTarget();
      ws.url = url;
      ws.readyState = 0; // CONNECTING
      ws.protocol = Array.isArray(protocols) ? protocols[0] : (protocols || "");
      ws.binaryType = "blob";
      ws.send = function (data) {
        handleSignerRequest(url, data, "ws").then((respData) => {
          const evt = new MessageEvent("message", { data: JSON.stringify(respData) });
          if (typeof ws.onmessage === "function") ws.onmessage(evt);
          ws.dispatchEvent(evt);
        });
      };
      ws.close = function () {
        ws.readyState = 3; // CLOSED
        const evt = new CloseEvent("close");
        if (typeof ws.onclose === "function") ws.onclose(evt);
        ws.dispatchEvent(evt);
      };
      setTimeout(() => {
        ws.readyState = 1; // OPEN
        const evt = new Event("open");
        if (typeof ws.onopen === "function") ws.onopen(evt);
        ws.dispatchEvent(evt);
      }, 10);
      return ws;
    }
    return new OrigWebSocket(url, protocols);
  }
  SignerWebSocket.prototype = OrigWebSocket.prototype;
  SignerWebSocket.CONNECTING = 0;
  SignerWebSocket.OPEN = 1;
  SignerWebSocket.CLOSING = 2;
  SignerWebSocket.CLOSED = 3;
  window.WebSocket = SignerWebSocket;

  console.log("[VyomKunji] Main-world network hooks installed (HTTP + WebSocket).");
})();
