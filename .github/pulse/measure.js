export async function worker({ urls, ip4, docker, plan, engine }, emit) {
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
            await ctx.route("**/*", (route) => {
              const req = route.request();
              if (
                req.method() !== "GET" ||
                new URL(req.url()).origin !== origin ||
                req.resourceType() === "websocket"
              ) {
                blocked++;
                return route.abort();
              }
              requests++;
              return route.continue();
            });
            await ctx.routeWebSocket("**/*", (socket) => socket.close());
            const page = await ctx.newPage();
            const client = await ctx.newCDPSession(page);
            await client.send("Network.enable");
            client.on(
              "Network.loadingFinished",
              (e) => (bytes += e.encodedDataLength),
            );
            page.on("response", (res) => {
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
            emit({
              i,
              device,
              metrics: { ...metrics, errors, blocked, requests, bytes },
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
