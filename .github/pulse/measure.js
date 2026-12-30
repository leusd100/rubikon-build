export async function worker(
  { urls, ip4, docker, plan, engine, probe, transfers },
  emit,
) {
  const { chromium } = engine ?? (await import("playwright-core"));
  const { hostname, origin } = new URL(urls[0]);
  const browser = await chromium.launch({
    ...(docker
      ? { executablePath: chromium.executablePath() }
      : { channel: "chrome" }),
    args: [
      "--host-resolver-rules=MAP " + hostname + " " + ip4 + ", MAP * ~NOTFOUND",
      "--disable-quic",
    ],
  });
  try {
    const os = await import("node:os");
    emit({
      version: browser.version(),
      environment: {
        runner: docker ? "Docker" : "Chrome",
        os: os.platform(),
        arch: os.arch(),
        cpuModel: os.cpus()[0]?.model || "unknown",
        cores: os.availableParallelism(),
      },
    });
    for (let round = 0; round < plan.count; round++) {
      for (const [i, url] of urls.entries()) {
        for (const [device, width, height, dpr] of plan.profiles) {
          const mobile = device === "mobile";
          const ctx = await browser.newContext({
            viewport: { width, height },
            isMobile: mobile,
            hasTouch: mobile,
            deviceScaleFactor: dpr,
            locale: plan.locale,
            serviceWorkers: "block",
            ...(mobile
              ? {
                  userAgent:
                    "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" +
                    browser.version() +
                    " Mobile Safari/537.36",
                }
              : {}),
          });
          try {
            let blocked = 0,
              errors = 0,
              requests = 0,
              bytes = 0;
            let mediaDeadline,
              mediaResponses = 0,
              released = 0;
            const media = probe?.kind === "Media";
            let hits = 0,
              targetURL;
            let page;
            await ctx.route("**/*", async (route) => {
              const req = route.request();
              if (
                req.method() !== "GET" ||
                new URL(req.url()).origin !== origin ||
                req.resourceType() === "websocket"
              ) {
                blocked++;
                return route.abort();
              }
              if (
                probe?.strategy &&
                req.url() === url &&
                req.isNavigationRequest() &&
                req.frame() === page.mainFrame()
              ) {
                try {
                  const response = await route.fetch({
                    maxRedirects: 0,
                    timeout: 15000,
                  });
                  const type = response.headers()["content-type"] || "";
                  if (
                    response.status() !== 200 ||
                    !/^text\/html\b/i.test(type) ||
                    (/charset/i.test(type) &&
                      !/charset\s*=\s*["']?utf-8/i.test(type))
                  )
                    throw Error();
                  const body = await response.body();
                  if (body.length > 4000000) throw Error();
                  const html = new TextDecoder("utf-8", { fatal: true }).decode(
                    body,
                  );
                  // Restrict this pilot to a single unambiguous, plain classic script.
                  const tags = [
                    ...html.matchAll(
                      /<script\s+src\s*=\s*(["'])(\/[^"'<>\s]+)\1\s*>\s*<\/script\s*>/gi,
                    ),
                  ].filter((m) => m[2].split(/[?#]/)[0] === probe.path);
                  if (tags.length !== 1 || html.includes("data-pulse-fix"))
                    throw Error();
                  const tag = tags[0],
                    strategy = probe.strategy;
                  const marked = tag[0].replace(
                    /^<script/i,
                    '<script data-pulse-fix=""' +
                      (["async", "defer"].includes(strategy)
                        ? " " + strategy
                        : ""),
                  );
                  const replacement =
                    strategy === "paint"
                      ? '<template data-pulse-fix="">' + marked + "</template>"
                      : marked;
                  const headers = { ...response.headers() };
                  for (const key of [
                    "content-encoding",
                    "content-length",
                    "transfer-encoding",
                  ])
                    delete headers[key];
                  return await route.fulfill({
                    status: 200,
                    headers,
                    body:
                      html.slice(0, tag.index) +
                      replacement +
                      html.slice(tag.index + tag[0].length),
                  });
                } catch {
                  errors++;
                  return route.abort();
                }
              }
              if (probe && new URL(req.url()).pathname === probe.path) {
                if (media && hits && targetURL !== req.url()) errors++;
                hits++;
                targetURL = req.url();
                if (
                  req.resourceType() !==
                    (media
                      ? "media"
                      : probe.kind === "JS"
                        ? "script"
                        : "stylesheet") ||
                  req.frame() !== page.mainFrame() ||
                  req.redirectedFrom()
                )
                  errors++;
                else if (media) {
                  // All range requests share the same initial hold.
                  mediaDeadline ??= performance.now() + probe.deferMs;
                  const wait = mediaDeadline - performance.now();
                  if (wait > 0)
                    await new Promise((resolve) => setTimeout(resolve, wait));
                  if (page.isClosed()) return;
                  requests++;
                  try {
                    await route.continue();
                    released++;
                  } catch {
                    errors++;
                  }
                  return;
                } else if (probe.empty)
                  return route.fulfill({
                    status: 200,
                    contentType:
                      probe.kind === "JS" ? "text/javascript" : "text/css",
                    body: "",
                  });
              }
              requests++;
              return route.continue();
            });
            await ctx.routeWebSocket("**/*", (socket) => socket.close());
            page = await ctx.newPage();
            if (probe) {
              page.on("pageerror", () => errors++);
              page.on("requestfailed", () => errors++);
            }
            if (probe?.strategy)
              await page.addInitScript((strategy) => {
                const state = (window.__pulseFix = { loaded: false });
                document.addEventListener(
                  "load",
                  (event) => {
                    const target = event.target;
                    if (
                      target instanceof HTMLScriptElement &&
                      target.hasAttribute("data-pulse-fix")
                    )
                      state.loaded = true;
                  },
                  true,
                );
                if (strategy === "paint") {
                  const observer = new PerformanceObserver((list) => {
                    if (
                      !list
                        .getEntries()
                        .some((e) => e.name === "first-contentful-paint")
                    )
                      return;
                    observer.disconnect();
                    const insert = () => {
                      const slot = document.querySelector(
                        "template[data-pulse-fix]",
                      );
                      const original = slot?.content.querySelector("script");
                      if (!original) return;
                      const script = document.createElement("script");
                      script.setAttribute("data-pulse-fix", "");
                      script.src = original.getAttribute("src");
                      slot.replaceWith(script);
                    };
                    if (document.readyState === "loading")
                      document.addEventListener("DOMContentLoaded", insert, {
                        once: true,
                      });
                    else insert();
                  });
                  observer.observe({ type: "paint", buffered: true });
                }
              }, probe.strategy);
            const client = await ctx.newCDPSession(page);
            await client.send("Network.enable");
            // PR diagnostics share the exact event and cutoff used by total bytes.
            const pending = new Map(),
              unfinished = [],
              completed = [];
            function track(item, type, url) {
              try {
                const u = new URL(url);
                if (u.origin === origin && u.pathname.length <= 512) {
                  item.path = u.pathname;
                  item.type = type;
                }
              } catch {
                /* Ignore non-HTTP entries. */
              }
            }
            if (transfers) {
              client.on("Network.requestWillBeSent", (e) => {
                const item = { start: e.timestamp };
                if (e.request?.url) track(item, e.type, e.request.url);
                if (pending.size < 2000) pending.set(e.requestId, item);
              });
              client.on("Network.responseReceived", (e) => {
                const item = pending.get(e.requestId);
                if (item) track(item, e.type, e.response.url);
              });
              client.on("Network.loadingFailed", (e) => {
                const item = pending.get(e.requestId);
                if (item?.path && unfinished.length < 2000)
                  unfinished.push({
                    ...item,
                    state: e.canceled ? "cancelled" : "failed",
                  });
                pending.delete(e.requestId);
              });
            }
            client.on("Network.loadingFinished", (e) => {
              bytes += e.encodedDataLength;
              if (!transfers) return;
              const item = pending.get(e.requestId);
              pending.delete(e.requestId);
              if (item?.path && completed.length < 2000)
                completed.push({
                  path: item.path,
                  type: item.type,
                  bytes: e.encodedDataLength,
                  ms: Math.max(
                    0,
                    Math.round((e.timestamp - item.start) * 1000),
                  ),
                });
            });
            page.on("response", (res) => {
              if (
                media &&
                res.url() === targetURL &&
                res.request().resourceType() === "media"
              ) {
                if ([200, 206].includes(res.status())) mediaResponses++;
                else errors++;
              }
              if (res.status() >= 400) errors++;
            });
            await page.addInitScript(() => {
              performance.setResourceTimingBufferSize(3000);
              let start = -Infinity,
                last = -Infinity,
                sum = 0;
              const data = (window.__pulseMetrics = { lcp: null, cls: 0 });
              new PerformanceObserver((list) => {
                for (const e of list.getEntries()) {
                  data.lcp = Math.round(e.startTime);
                  data.element = e.element?.tagName;
                  data.src = e.url;
                  let node = e.element;
                  const parts = [];
                  while (node && parts.length < 5) {
                    let part = node.localName;
                    if (node.id) {
                      parts.unshift(part + "#" + CSS.escape(node.id));
                      break;
                    }
                    const peers = node.parentElement
                      ? [...node.parentElement.children].filter(
                          (n) => n.localName === node.localName,
                        )
                      : [];
                    if (peers.length > 1)
                      part += ":nth-of-type(" + (peers.indexOf(node) + 1) + ")";
                    parts.unshift(part);
                    node = node.parentElement;
                  }
                  data.selector = parts.join(" > ").slice(0, 350);
                }
              }).observe({ type: "largest-contentful-paint", buffered: true });
              new PerformanceObserver((list) => {
                for (const e of list.getEntries()) {
                  if (e.hadRecentInput) continue;
                  if (
                    e.startTime - last >= 1000 ||
                    e.startTime - start >= 5000
                  ) {
                    start = e.startTime;
                    sum = 0;
                  }
                  last = e.startTime;
                  sum += e.value;
                  data.cls = Math.max(data.cls, sum);
                }
              }).observe({ type: "layout-shift", buffered: true });
            });
            const res = await page.goto(url, {
              timeout: 25000,
              waitUntil: "load",
            });
            if (res?.status() !== 200 || new URL(page.url()).origin !== origin)
              throw Error("Навігація HTTP " + res?.status());
            await page.waitForTimeout(plan.delay);
            if (engine && page.url() !== url)
              throw Error("PR route changed during measurement");
            const metrics = await page.evaluate(() => {
              const nav = performance.getEntriesByType("navigation")[0];
              const { selector, src } = window.__pulseMetrics;
              const all = performance
                .getEntriesByType("resource")
                .filter((r) => r.name.startsWith(location.origin + "/"));
              const resources = [nav, ...all.slice(0, 500)].map((r, i) => {
                const path = new URL(r.name).pathname.slice(0, 350);
                const mime = r.contentType || "";
                const kind = !i
                  ? "HTML"
                  : /javascript/.test(mime) || /\.m?js$/i.test(path)
                    ? "JS"
                    : /text\/css/.test(mime) || /\.css$/i.test(path)
                      ? "CSS"
                      : /font/.test(mime) || /\.(woff2?|ttf|otf)$/i.test(path)
                        ? "Шрифти"
                        : /image/.test(mime) ||
                            /\.(png|jpe?g|webp|avif|svg|gif|ico)$/i.test(
                              path,
                            ) ||
                            r.initiatorType === "img"
                          ? "Зображення"
                          : "Інше";
                return {
                  path,
                  kind,
                  start: Math.round(r.startTime),
                  first: Math.round(r.responseStart),
                  end: Math.round(r.responseEnd),
                  bytes: r.transferSize,
                  status: r.responseStatus,
                  blocking: i > 0 && r.renderBlockingStatus === "blocking",
                  target: r.name === src,
                };
              });
              const trace = {
                selector,
                hasImage: !!src,
                resources,
                omitted: Math.max(0, all.length - 500),
                blockingSupport:
                  "renderBlockingStatus" in PerformanceResourceTiming.prototype,
              };
              return {
                trace,
                lcp: window.__pulseMetrics.lcp,
                cls: window.__pulseMetrics.cls,
                element: window.__pulseMetrics.element,
                ttfb: Math.round(nav.responseStart - nav.startTime),
                fcp:
                  Math.round(
                    performance.getEntriesByName("first-contentful-paint")[0]
                      ?.startTime,
                  ) || null,
                overflow: Math.max(
                  0,
                  document.documentElement.scrollWidth - innerWidth,
                ),
              };
            });
            if (probe) {
              // Comparability evidence stays inside this process.
              metrics.probe = {
                hits,
                targetURL,
                ...(media ? { released, mediaResponses } : {}),
                loaded: probe.strategy
                  ? await page.evaluate((href) => {
                      const tags = document.querySelectorAll(
                        "script[data-pulse-fix]",
                      );
                      return (
                        tags.length === 1 &&
                        tags[0].src === href &&
                        window.__pulseFix?.loaded === true
                      );
                    }, targetURL)
                  : undefined,
                text: await page.evaluate(() => document.body.innerText),
                screen: await page.screenshot({ timeout: 5000 }),
              };
              if (page.url() !== url) errors++;
            }
            emit({
              i,
              device,
              metrics: {
                ...metrics,
                errors,
                blocked,
                requests,
                bytes,
                ...(transfers
                  ? {
                      completed,
                      unfinished: [
                        ...unfinished,
                        ...Array.from(pending.values())
                          .filter((r) => r.path)
                          .map((r) => ({ ...r, state: "pending" })),
                      ],
                    }
                  : {}),
              },
            });
          } catch (e) {
            emit({
              i,
              device,
              metrics: { error: e.message.split("\n")[0].slice(0, 140) },
            });
          } finally {
            await ctx.close();
          }
        }
      }
    }
  } finally {
    await browser.close();
  }
}
