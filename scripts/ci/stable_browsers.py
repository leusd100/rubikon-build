"""Read-only production smoke test. Use a fresh WebDriver session, never a personal profile."""

import argparse
import os
import shutil
from pathlib import Path

from selenium import webdriver
from selenium.common.exceptions import StaleElementReferenceException, WebDriverException
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as ec
from selenium.webdriver.support.ui import WebDriverWait

SITE = "https://rubikonbuild.com"
PAGES = (
    "/", "/angary", "/napryamky", "/zernoskhovyshcha", "/metalokonstruktsii",
    "/betonni-roboty", "/pokrivelni-roboty", "/yak-pratsyuiemo", "/pro-nas",
    "/polityka-konfidentsiinosti",
)


def browser_session(name):
    if name == "safari":
        return webdriver.Safari()
    chrome = name == "chrome"
    binary = shutil.which("google-chrome" if chrome else "firefox")
    if not binary:
        raise RuntimeError(f"Installed {name} browser missing")
    options = webdriver.ChromeOptions() if chrome else webdriver.FirefoxOptions()
    options.binary_location = binary
    options.add_argument("--headless=new" if chrome else "-headless")
    driver = webdriver.Chrome if chrome else webdriver.Firefox
    return driver(options=options)


def check_page(driver, path):
    wait = WebDriverWait(driver, 15, ignored_exceptions=(StaleElementReferenceException,))

    def visible(selector):
        return wait.until(ec.visibility_of_element_located((By.CSS_SELECTOR, selector)), selector)

    def ready(expression):
        wait.until(lambda d: d.execute_script("return " + expression), expression)

    driver.get(SITE + path)
    ready("document.documentElement.dataset.heroHeader === 'top'")
    if driver.current_url.rstrip("/") != (SITE + path).rstrip("/"):
        raise RuntimeError(f"Unexpected navigation to {driver.current_url}")
    visible("main h1")
    if path == "/":
        consent = wait.until(ec.element_to_be_clickable((By.XPATH, "//button[normalize-space()='Лише необхідні']")))
        consent.click()
        wait.until(ec.invisibility_of_element_located((By.CSS_SELECTOR, ".cookie-banner")))
        for _ in range(2):
            before = driver.find_element(By.TAG_NAME, "html").get_attribute("data-theme")
            visible(".theme-switch").click()
            expected = "light" if before == "dark" else "dark"
            wait.until(lambda d: d.find_element(By.TAG_NAME, "html").get_attribute("data-theme") == expected)

    for y, state in [(33, "scrolled"), (32, "top"), (600, "scrolled"), (0, "top")]:
        driver.execute_async_script("""
            const [y, done] = arguments;
            requestAnimationFrame(() => {
              window.scrollTo({top: y, behavior: 'instant'});
              requestAnimationFrame(() => requestAnimationFrame(() => done(true)));
            });
        """, y)
        wait.until(lambda d: d.execute_script(
            "return scrollY === arguments[0] && document.documentElement.dataset.heroHeader === arguments[1]",
            y, state), f"Header at {y}px")
    ready("document.documentElement.scrollWidth <= innerWidth + 1")

    if path == "/":
        frames = wait.until(ec.presence_of_element_located((By.CSS_SELECTOR, ".hv2-scope-chips[data-frames]")))
        driver.execute_script("arguments[0].scrollIntoView({block:'center',behavior:'instant'})", frames)
        ready("""Array.from(document.querySelectorAll('.hv2-scope-chips[data-frames] li')).some(el => {
            const rect = el.getBoundingClientRect();
            return getComputedStyle(el).opacity === '1' && rect.top < innerHeight && rect.bottom > 0;
        })""")
        driver.execute_script("window.scrollTo({top: 0, behavior: 'instant'})")
        ready("document.documentElement.dataset.heroHeader === 'top'")
        driver.set_window_size(820, 850)
        summary = visible(".mobile-menu summary")
        summary.click()
        visible(".mobile-menu nav")
        summary.send_keys(Keys.ESCAPE)
        ready("!document.querySelector('.mobile-menu').open && document.activeElement.matches('.mobile-menu summary')")
        driver.set_window_size(1280, 850)
        ready("innerWidth > 1000")
        if driver.execute_script("return matchMedia('(prefers-reduced-motion: reduce)').matches"):
            ready("""Array.from(document.querySelectorAll('.hero video')).every(v => v.paused && !v.src)
                && !document.querySelector('.hero-video-control')""")
            poster = visible(".hero .direction-hero-poster")
            wait.until(lambda d: poster.get_property("naturalWidth") > 0, "Reduced motion poster loaded")
            print("Verified reduced motion poster without attached videos")
            return
        print("Checking autoplay, pause and resume")
        ready("Array.from(document.querySelectorAll('.hero video')).some(v => !v.paused && v.currentTime > 0)")
        pause = visible(".hero-video-control")
        pause.click()
        ready("Array.from(document.querySelectorAll('.hero video')).every(v => v.paused)")
        pause.click()
        ready("Array.from(document.querySelectorAll('.hero video')).some(v => !v.paused)")
    elif path == "/angary":
        tab = visible("#hc-step-shell-tab")
        driver.execute_script("arguments[0].scrollIntoView({block:'center',behavior:'instant'})", tab)
        tab.click()
        wait.until(lambda d: tab.get_attribute("aria-selected") == "true", "Configurator shell step")
        visible("#hc-step-size-tab").click()
        ready("document.querySelector('#hc-step-size-tab').getAttribute('aria-selected') === 'true'")
    elif path == "/pro-nas":
        # Check required controls without typing, executing a challenge or submitting a lead.
        visible(".inquiry-form input[type=tel]")
        visible(".inquiry-form .inquiry-consent")
        ready("document.querySelector('.inquiry-submit')?.disabled === false")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("browser", choices=("chrome", "firefox", "safari"))
    name = parser.parse_args().browser
    failed = []
    with browser_session(name) as driver:
        version = driver.capabilities["browserVersion"]
        print(f"{name} {version}")
        driver.set_page_load_timeout(40)
        for path in PAGES:
            try:
                driver.set_window_size(1280, 850)
                check_page(driver, path)
                print("PASS", path)
            except (RuntimeError, WebDriverException) as error:
                print("FAIL", path, str(error)[:600])
                print(driver.execute_script("""
                    return {y: scrollY, header: document.documentElement.dataset.heroHeader,
                      width: innerWidth, visibility: document.visibilityState,
                      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
                      videos: Array.from(document.querySelectorAll('.hero video'), v => ({
                        src: v.getAttribute('src'), time: v.currentTime, paused: v.paused,
                        muted: v.muted, ready: v.readyState, error: v.error?.code ?? null,
                        mp4: v.canPlayType('video/mp4; codecs="avc1.42E01E"')
                      }))};
                """))
                failed.append(path)
                folder = Path("browser-failures")
                folder.mkdir(exist_ok=True)
                driver.save_screenshot(str(folder / f"{path[1:] or 'home'}.png"))
    summary = f"{name} {version} — {len(PAGES) - len(failed)}/{len(PAGES)} pages passed"
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as report:
            print(summary, file=report)
    if failed:
        raise SystemExit(f"{summary}. Failures: {', '.join(failed)}")
    print(summary)


if __name__ == "__main__":
    main()
