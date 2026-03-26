#!/usr/bin/env python3
"""
═══════════════════════════════════════════════════════════════════
Mahakim.ma API Proxy — FastAPI + Playwright + Stealth
بوابة محاكم المغربية — بروكسي API
═══════════════════════════════════════════════════════════════════

Endpoints:
  POST /api/search       — البحث عن ملف قضائي
  POST /api/search/async — بحث غير متزامن (webhook)
  GET  /api/health       — حالة السيرفر
  GET  /api/diagnose     — تشخيص الاتصال بالموقع + لقطة شاشة
  GET  /api/screenshot/{name} — عرض لقطة شاشة محفوظة
"""

import asyncio
import base64
import json
import logging
import os
import random
import re
import sys
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel

# ── إعداد المسارات ────────────────────────────────────────────────
ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

# ── اكتشاف متصفح Chromium — يعمل في أي بيئة ──────────────────────

def get_chromium_executable() -> Optional[str]:
    """
    اكتشاف مسار Chromium بترتيب الأولوية:
      1. متغير البيئة CHROMIUM_PATH  (تحديد صريح)
      2. google-chrome-stable / google-chrome من PATH  (Ubuntu/Debian)
      3. chromium / chromium-browser من PATH           (Ubuntu/Alpine)
      4. مسارات ثابتة شائعة                           (مختلف التوزيعات)
      5. Playwright bundled Chromium                    (fallback شامل)
      6. Replit NixOS path                              (Replit فقط)
    """
    import shutil
    import glob

    # 1. متغير بيئة صريح
    env_path = os.environ.get("CHROMIUM_PATH", "").strip()
    if env_path and os.path.isfile(env_path):
        log.info(f"🌐 Chromium من CHROMIUM_PATH: {env_path}")
        return env_path

    # 2-3. بحث في PATH
    for name in ("google-chrome-stable", "google-chrome", "chromium-browser", "chromium"):
        found = shutil.which(name)
        if found:
            log.info(f"🌐 Chromium من PATH: {found}")
            return found

    # 4. مسارات ثابتة شائعة (Ubuntu / Debian / CentOS / Alpine)
    KNOWN_PATHS = [
        "/usr/bin/google-chrome-stable",
        "/usr/bin/google-chrome",
        "/usr/bin/chromium-browser",
        "/usr/bin/chromium",
        "/opt/google/chrome/chrome",
        "/opt/google/chrome/google-chrome",
        "/usr/local/bin/chromium",
        "/snap/bin/chromium",
    ]
    for path in KNOWN_PATHS:
        if os.path.isfile(path):
            log.info(f"🌐 Chromium (مسار ثابت): {path}")
            return path

    # 5. Playwright bundled Chromium
    try:
        import playwright
        pw_base = os.path.dirname(os.path.dirname(playwright.__file__))
        patterns = [
            os.path.join(pw_base, "playwright", "driver", "package", ".local-chromium", "**", "chrome"),
            os.path.join(os.path.expanduser("~"), ".cache", "ms-playwright", "chromium-*", "chrome-linux", "chrome"),
            "/tmp/playwright/chromium-*/chrome-linux/chrome",
        ]
        for pattern in patterns:
            matches = glob.glob(pattern, recursive=True)
            if matches:
                log.info(f"🌐 Playwright Chromium: {matches[0]}")
                return matches[0]
    except Exception:
        pass

    # 6. Replit NixOS (آخر خيار)
    nix_pattern = "/nix/store/*chromium*/bin/chromium"
    nix_matches = glob.glob(nix_pattern)
    if nix_matches:
        log.info(f"🌐 Replit NixOS Chromium: {nix_matches[0]}")
        return nix_matches[0]

    log.warning("⚠️ لم يُعثر على Chromium — سيستخدم Playwright المتصفح المضمّن")
    return None

from playwright.async_api import async_playwright, Browser, BrowserContext, Page

# ── إعداد السجل ───────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
)
log = logging.getLogger("mahakim-api")

# ── الثوابت ───────────────────────────────────────────────────────
MAHAKIM_URL  = "https://www.mahakim.ma/#/suivi/dossier-suivi"
PROXY_SERVER = os.getenv("WARP_PROXY", "socks5://127.0.0.1:4000")
USE_PROXY    = os.getenv("USE_PROXY", "false").lower() == "true"
TIMEOUT_MS   = int(os.getenv("SCRAPER_TIMEOUT_MS", "60000"))
MAX_RETRIES  = int(os.getenv("SCRAPER_MAX_RETRIES", "3"))
GAS_BRIDGE_URL = os.getenv("GAS_BRIDGE_URL", "").strip()
SCREENSHOTS_DIR = Path("/tmp/mahakim_screenshots")
SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)

# ══════════════════════════════════════════════════════════════════
# GAS Bridge — جسر Google Apps Script
# (بديل مجاني لـ Playwright يعمل من أي IP جغرافي)
# ══════════════════════════════════════════════════════════════════

def _gas_extract(ci: dict, *keys: str, default: str = "") -> str:
    """استخراج قيمة من dict بقائمة مفاتيح محتملة"""
    for k in keys:
        v = ci.get(k)
        if v and str(v).strip():
            return str(v).strip()
    return default


def normalize_gas_response(gas: dict, numero: str, code: str, annee: str) -> dict:
    """تحويل استجابة GAS إلى نفس صيغة استجابة Playwright"""
    ci = gas.get("caseInfo") or {}

    judge = _gas_extract(
        ci, "juge", "magistrat", "juge_instructeur", "rapporteur",
        "judge", "القاضي", "المقرر", "المستشار"
    )
    case_type = _gas_extract(
        ci, "typeAffaire", "typeDossier", "type_affaire", "type",
        "نوع", "نوع الملف"
    )
    subject = _gas_extract(
        ci, "objet", "subject", "description", "الموضوع"
    )
    registration_date = _gas_extract(
        ci, "dateEnregistrement", "date_enregistrement", "تاريخ التسجيل"
    )
    national_number = _gas_extract(
        ci, "numeroNational", "numero_national", "الرقم الوطني", "الرقم الوطني للملف"
    )
    last_judgment = _gas_extract(
        ci, "dernierJugement", "dernierDecision", "decision",
        "آخر حكم", "آخر قرار"
    )
    department = _gas_extract(ci, "section", "chambre", "الشعبة", "div")
    session_time = _gas_extract(ci, "heure", "الساعة")
    court_room   = _gas_extract(ci, "salle", "القاعة")

    raw_procs = gas.get("procedures") or []
    procedures = []
    for i, p in enumerate(raw_procs):
        procedures.append({
            "date":             p.get("date") or "",
            "hearing_date":     p.get("date") or "",
            "session_type":     p.get("action") or "",
            "action_type":      p.get("action") or "",
            "decision":         p.get("decision") or "",
            "next_session_date": p.get("nextDate") or "",
            "sort_order":       i + 1,
        })

    # الجلسة المقبلة
    next_date = gas.get("nextSessionDate") or ""

    return {
        "status":         "success",
        "source":         gas.get("source", "gas_bridge"),
        "session_id":     str(uuid.uuid4())[:8],
        "case_number":    f"{numero}/{code}/{annee}",
        "timestamp":      datetime.utcnow().isoformat(),
        "case_info":      ci,
        "case_card": {
            "department":        department,
            "national_number":   national_number,
            "last_judgment":     last_judgment,
            "judge":             judge,
            "case_type":         case_type,
            "subject":           subject,
            "registration_date": registration_date,
            "session_time":      session_time,
            "court_room":        court_room,
        },
        "procedures":          procedures,
        "parties":             [],
        "structured_parties":  [],
        "next_session_date":   next_date,
        "next_session_time":   session_time,
        "next_session_room":   court_room,
        "participation_type":  _gas_extract(ci, "typeParticipation", "participation_type", "نوع المشاركة"),
        "api_responses":       [{"url": "gas_bridge", "status": 200, "body": json.dumps(ci)[:800]}],
        "screenshots":         [],
        "error":               None,
        "gas_logs":            gas.get("logs", []),
    }


async def call_gas_bridge(
    numero: str, code: str, annee: str,
    court: str = "", primary_court: str = "", search_primary: bool = False
) -> dict:
    """استدعاء Google Apps Script Bridge وإرجاع نتيجة منظّمة"""
    if not GAS_BRIDGE_URL:
        raise RuntimeError("GAS_BRIDGE_URL غير مضبوط")

    payload: dict = {
        "action": "search",
        "numero": numero,
        "code":   code,
        "annee":  annee,
    }
    if search_primary and primary_court:
        payload["appealCourt"]  = court
        payload["primaryCourt"] = primary_court
    else:
        payload["appealCourt"] = court

    log.info(f"[GAS] ▶ Bridge call: {numero}/{code}/{annee} court={court}")

    async with httpx.AsyncClient(timeout=120.0) as client:
        resp = await client.post(
            GAS_BRIDGE_URL,
            json=payload,
            headers={"Content-Type": "application/json"},
        )

    if resp.status_code != 200:
        raise RuntimeError(f"GAS Bridge HTTP {resp.status_code}: {resp.text[:300]}")

    gas_result = resp.json()
    log.info(f"[GAS] ◀ status={gas_result.get('status')} source={gas_result.get('source')}")
    if gas_result.get("logs"):
        log.info(f"[GAS] logs: {' | '.join(gas_result['logs'][-5:])}")

    if gas_result.get("status") == "success":
        return normalize_gas_response(gas_result, numero, code, annee)

    reason = gas_result.get("error") or gas_result.get("reason") or "no_data"
    logs   = " | ".join((gas_result.get("logs") or [])[-3:])
    raise RuntimeError(f"GAS: {reason} — {logs}")

# ── نماذج البيانات ────────────────────────────────────────────────

class SearchRequest(BaseModel):
    numero: str
    code: str
    annee: str
    court: Optional[str] = ""
    primary_court: Optional[str] = ""
    search_primary: Optional[bool] = False
    webhook_url: Optional[str] = None
    case_id: Optional[str] = None
    use_proxy: Optional[bool] = None


class AsyncSearchRequest(SearchRequest):
    webhook_url: str


# ── Selectors للموقع ─────────────────────────────────────────────

SELECTORS = {
    "numero_input": [
        "input[formcontrolname='numero']",
        "input[name='numero']",
        "input[placeholder*='رقم']",
        "#numero",
        "input.numero-input",
    ],
    "code_input": [
        "input[formcontrolname='mark']",
        "input[formcontrolname='code']",
        "input[name='mark']",
        "select[formcontrolname='mark']",
        "#mark",
        "mat-select[formcontrolname='mark']",
    ],
    "annee_input": [
        "input[formcontrolname='annee']",
        "input[name='annee']",
        "input[placeholder*='سنة']",
        "#annee",
        "select[formcontrolname='annee']",
    ],
    "court_select": [
        "p-dropdown[formcontrolname='tribunal']",
        "select[formcontrolname='tribunal']",
        "p-dropdown[formcontrolname='juridiction']",
        "select[formcontrolname='juridiction']",
        "mat-select[formcontrolname='juridiction']",
        "#tribunal",
        "#juridiction",
    ],
    "primary_court_checkbox": [
        "label:has-text('هل تريد البحث بالمحاكم الابتدائية')",
        ".p-checkbox-box",
        "p-checkbox .p-checkbox-box",
        ".p-checkbox",
        "p-checkbox",
        "label[for='groupname']",
    ],
    "primary_court_checkbox_input": [
        "input[type='checkbox'][name='groupname']",
        "input[type='checkbox']",
    ],
    "primary_court_select": [
        "p-dropdown[formcontrolname='tribunalPremierInstance']",
        "p-dropdown[formcontrolname='tribunalPI']",
        "p-dropdown[formcontrolname='tribunalPremierDegre']",
        "p-dropdown[formcontrolname='tribunalPremInst']",
        "select[formcontrolname='tribunalPremierInstance']",
    ],
    "search_button": [
        "button[type='submit']",
        "button.btn-search",
        "button.search-btn",
        "button:has-text('بحث')",
        "button:has-text('Rechercher')",
        "input[type='submit']",
    ],
    "results_container": [
        ".results-container",
        ".search-results",
        "mat-table",
        ".mat-table",
        "table",
        ".dossier-details",
        "app-result",
    ],
    "no_results": [
        ":text('لا توجد أية نتيجة للبحث')",
        ":text('لا توجد نتائج')",
        ":text('لم يتم العثور')",
        ":text('Aucun résultat')",
        ".no-results",
        ".empty-state",
    ],
}

# ── دوال مساعدة ──────────────────────────────────────────────────

async def human_delay(min_s: float = 0.5, max_s: float = 2.0):
    await asyncio.sleep(random.uniform(min_s, max_s))


async def human_type(page: Page, selector: str, text: str):
    """كتابة نص حرفاً حرفاً بسرعة بشرية"""
    await page.click(selector)
    await human_delay(0.2, 0.5)
    await page.fill(selector, "")
    for char in text:
        await page.keyboard.type(char, delay=random.randint(50, 150))
    await human_delay(0.3, 0.8)


async def wait_for_angular(page: Page, timeout: int = 30000):
    """انتظار Angular حتى يستقر"""
    try:
        await page.wait_for_function(
            """() => {
                const ng = window.getAllAngularTestabilities
                    ? window.getAllAngularTestabilities()
                    : [];
                return ng.length === 0 || ng.every(t => t.isStable());
            }""",
            timeout=timeout,
        )
        log.info("✅ Angular stable")
    except Exception:
        log.warning("⚠️ Angular stability check timed out — continuing")
        try:
            await page.wait_for_load_state("networkidle", timeout=10000)
        except Exception:
            pass


async def find_element(page: Page, selector_list: list, description: str):
    """البحث عن عنصر باستخدام قائمة selectors"""
    for selector in selector_list:
        try:
            el = await page.query_selector(selector)
            if el and await el.is_visible():
                log.info(f"  ✅ Found {description}: {selector}")
                return el, selector
        except Exception:
            continue
    log.warning(f"  ❌ Not found: {description}")
    return None, None


def save_screenshot(page_or_bytes, name: str) -> str:
    """حفظ لقطة شاشة وإرجاع المسار"""
    path = SCREENSHOTS_DIR / f"{name}_{int(time.time())}.png"
    return str(path)


async def check_antibot(page: Page) -> bool:
    """تحقق من وجود صفحة تحدي Bot"""
    try:
        html = await page.content()
        is_blocked = bool(
            re.search(r"<script[^>]*>.*?(eval|atob|charCodeAt).*?</script>", html, re.S)
        )
        if is_blocked:
            log.warning("🤖 Anti-bot challenge detected!")
        return is_blocked
    except Exception:
        return False


# ── المتصفح ──────────────────────────────────────────────────────

async def create_browser_context(use_proxy: bool = False):
    """إنشاء متصفح Playwright مع Stealth"""
    pw = await async_playwright().start()

    launch_opts: Dict[str, Any] = {
        "headless": True,
        "args": [
            "--disable-blink-features=AutomationControlled",
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--disable-web-security",
            "--disable-extensions",
            "--disable-gpu",
            "--lang=ar",
            "--disable-background-timer-throttling",
            "--disable-backgrounding-occluded-windows",
            "--disable-renderer-backgrounding",
        ],
    }

    # استخدام Chromium النظامي (NixOS) إذا توفر
    chromium_path = get_chromium_executable()
    if chromium_path:
        launch_opts["executable_path"] = chromium_path
        log.info(f"🖥️ Using system Chromium: {chromium_path}")
    else:
        log.info("🖥️ Using Playwright bundled Chromium")

    if use_proxy:
        launch_opts["proxy"] = {"server": PROXY_SERVER}
        log.info(f"🔌 Using proxy: {PROXY_SERVER}")

    browser = await pw.chromium.launch(**launch_opts)

    context = await browser.new_context(
        viewport={"width": 1366, "height": 768},
        locale="ar-MA",
        timezone_id="Africa/Casablanca",
        user_agent=(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/120.0.0.0 Safari/537.36"
        ),
        extra_http_headers={
            "Accept-Language": "ar,fr;q=0.9,en;q=0.8",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
    )

    # Stealth: إخفاء webdriver
    await context.add_init_script("""
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        window.chrome = { runtime: {}, loadTimes: () => {}, csi: () => {}, app: {} };
        Object.defineProperty(navigator, 'plugins', {
            get: () => [
                { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer' },
                { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai' },
                { name: 'Native Client', filename: 'internal-nacl-plugin' }
            ]
        });
        Object.defineProperty(navigator, 'languages', { get: () => ['ar', 'fr', 'en'] });
        const originalQuery = window.navigator.permissions.query;
        window.navigator.permissions.query = (p) =>
            p.name === 'notifications'
                ? Promise.resolve({ state: Notification.permission })
                : originalQuery(p);
        Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 0 });
        window.outerWidth = 1366;
        window.outerHeight = 768;
    """)

    page = await context.new_page()
    return pw, browser, context, page


# ── البحث الرئيسي ────────────────────────────────────────────────

async def select_pdropdown(page: Page, selector: str, value: str, description: str):
    """اختيار عنصر من قائمة PrimeNG المنسدلة"""
    try:
        el = await page.query_selector(selector)
        if not el:
            log.warning(f"  ⚠️ {description}: dropdown not found ({selector})")
            return False
        await el.click()
        await human_delay(0.8, 1.5)
        panel = await page.wait_for_selector(".p-dropdown-panel", timeout=5000)
        if not panel:
            log.warning(f"  ⚠️ {description}: panel did not open")
            await page.keyboard.press("Escape")
            return False
        opt = await page.query_selector(f".p-dropdown-item:has-text('{value}')")
        if opt:
            await opt.click()
            await human_delay(0.5, 1.0)
            log.info(f"  ✅ {description}: اختُير '{value}'")
            return True
        all_opts = await page.query_selector_all(".p-dropdown-item")
        texts = [await o.inner_text() for o in all_opts]
        log.warning(f"  ⚠️ '{value}' غير موجود في {description}. الخيارات: {texts[:10]}")
        await page.keyboard.press("Escape")
        return False
    except Exception as e:
        log.warning(f"  ⚠️ {description} فشل: {e}")
        try:
            await page.keyboard.press("Escape")
        except Exception:
            pass
        return False


async def search_case(
    page: Page,
    numero: str,
    code: str,
    annee: str,
    court: str = "",
    primary_court: str = "",
    search_primary: bool = False,
    session_id: str = "",
) -> dict:
    """البحث عن ملف في بوابة محاكم المغربية"""

    result = {
        "status": "pending",
        "session_id": session_id or str(uuid.uuid4()),
        "case_number": f"{numero}/{code}/{annee}",
        "timestamp": datetime.now().isoformat(),
        "case_info": {},
        "procedures": [],
        "parties": [],
        "next_session_date": None,
        "error": None,
        "screenshots": [],
    }

    try:
        # ── الخطوة 1: فتح الصفحة ──
        log.info(f"🔍 Navigating to mahakim.ma | Case: {numero}/{code}/{annee}")
        await page.goto(MAHAKIM_URL, wait_until="domcontentloaded", timeout=TIMEOUT_MS)
        await human_delay(2, 4)

        # انتظار Angular stability الكاملة
        await wait_for_angular(page, timeout=20000)
        await human_delay(3, 5)  # وقت إضافي لتحميل المكوّن

        # انتظار حقول الإدخال
        try:
            await page.wait_for_selector(
                "input[formcontrolname='numero']",
                timeout=15000,
                state="visible",
            )
            log.info("✅ Form fields loaded")
        except Exception:
            log.warning("⚠️ Form fields not visible yet — continuing anyway")

        # ── الخطوة 2: كشف حماية البوتات ──
        if await check_antibot(page):
            screenshot_path = SCREENSHOTS_DIR / f"antibot_{session_id}.png"
            await page.screenshot(path=str(screenshot_path), full_page=True)
            result["status"] = "blocked"
            result["error"] = "تم رصد حماية من البوتات — يرجى تفعيل WARP proxy"
            result["screenshots"].append(str(screenshot_path))
            return result

        # لقطة شاشة أولية
        screenshot_path = SCREENSHOTS_DIR / f"initial_{session_id}.png"
        await page.screenshot(path=str(screenshot_path), full_page=True)
        result["screenshots"].append(str(screenshot_path))

        # ── الخطوة 3: البحث عن حقول الإدخال ──
        num_el, num_sel = await find_element(page, SELECTORS["numero_input"], "رقم الملف")
        code_el, code_sel = await find_element(page, SELECTORS["code_input"], "رمز الملف")
        annee_el, annee_sel = await find_element(page, SELECTORS["annee_input"], "السنة")

        if not num_el or not annee_el:
            # تجميع معلومات الحقول المتاحة للتشخيص
            inputs = await page.query_selector_all("input, select, mat-select, mat-form-field")
            input_info = []
            for inp in inputs[:20]:
                try:
                    tag = await inp.evaluate("el => el.tagName")
                    attrs = await inp.evaluate("""el => {
                        const a = {};
                        for (const attr of el.attributes) a[attr.name] = attr.value;
                        return a;
                    }""")
                    input_info.append({"tag": tag, "attrs": attrs})
                except Exception:
                    pass

            result["status"] = "selectors_not_found"
            result["error"] = "لم يتم العثور على حقول الإدخال — قد تغير DOM الموقع"
            result["available_inputs"] = input_info
            return result

        # ── الخطوة 4: تعبئة الحقول ──
        log.info("📝 Filling search fields...")

        # رقم الملف
        await human_type(page, num_sel, numero)

        # رمز الملف
        if code_el and code_sel:
            tag = await code_el.evaluate("el => el.tagName.toLowerCase()")
            if tag == "select":
                try:
                    await page.select_option(code_sel, value=code)
                except Exception:
                    await human_type(page, code_sel, code)
            elif "mat-select" in code_sel:
                await code_el.click()
                await human_delay(0.5, 1)
                try:
                    opt = await page.query_selector(f"mat-option:has-text('{code}')")
                    if opt:
                        await opt.click()
                    else:
                        await page.keyboard.press("Escape")
                        await human_type(page, num_sel.replace("numero", "mark"), code)
                except Exception:
                    await page.keyboard.press("Escape")
            else:
                await human_type(page, code_sel, code)

        # السنة
        if annee_el and annee_sel:
            tag = await annee_el.evaluate("el => el.tagName.toLowerCase()")
            if tag == "select":
                try:
                    await page.select_option(annee_sel, value=annee)
                except Exception:
                    await human_type(page, annee_sel, annee)
            else:
                await human_type(page, annee_sel, annee)

        await human_delay(0.5, 1.5)

        # ── اختيار محكمة الاستئناف (اختياري) ──
        if court:
            court_el, court_sel = await find_element(page, SELECTORS["court_select"], "محكمة الاستئناف")
            if court_el and court_sel:
                tag = await court_el.evaluate("el => el.tagName.toLowerCase()")
                try:
                    if tag == "select":
                        await page.select_option(court_sel, label=court)
                        log.info(f"  ✅ محكمة الاستئناف: {court}")
                    elif "p-dropdown" in court_sel:
                        await select_pdropdown(page, court_sel, court, "محكمة الاستئناف")
                    elif "mat-select" in court_sel:
                        await court_el.click()
                        await page.wait_for_selector(".mat-select-panel", timeout=5000)
                        opt = await page.query_selector(f"mat-option:has-text('{court}')")
                        if opt:
                            await opt.click()
                            log.info(f"  ✅ محكمة الاستئناف: {court}")
                        else:
                            await page.keyboard.press("Escape")
                except Exception as e:
                    log.warning(f"  ⚠️ فشل اختيار محكمة الاستئناف: {e}")

        # ── البحث في المحاكم الابتدائية (تعليم الخيار ثم اختيار المحكمة) ──
        if search_primary or primary_court:
            log.info("☑️ تفعيل البحث في المحاكم الابتدائية...")
            try:
                # التحقق من حالة الـcheckbox عبر الـinput المخفي
                chk_input = None
                for inp_sel in SELECTORS["primary_court_checkbox_input"]:
                    try:
                        el = await page.query_selector(inp_sel)
                        if el:
                            chk_input = el
                            break
                    except Exception:
                        continue

                is_already_checked = False
                if chk_input:
                    try:
                        is_already_checked = await chk_input.evaluate("el => el.checked")
                    except Exception:
                        pass

                if not is_already_checked:
                    # النقر على العنصر المرئي (label أو p-checkbox-box)
                    clicked_chk = False
                    for chk_sel in SELECTORS["primary_court_checkbox"]:
                        try:
                            chk_el = await page.query_selector(chk_sel)
                            if chk_el:
                                try:
                                    await chk_el.click(timeout=5000)
                                    clicked_chk = True
                                    log.info(f"  ✅ تم النقر على الـcheckbox: {chk_sel}")
                                    break
                                except Exception:
                                    # محاولة JavaScript click
                                    try:
                                        await chk_el.evaluate("el => el.click()")
                                        clicked_chk = True
                                        log.info(f"  ✅ JS click على الـcheckbox: {chk_sel}")
                                        break
                                    except Exception:
                                        continue
                        except Exception:
                            continue

                    if not clicked_chk:
                        # محاولة أخيرة: JavaScript مباشر على الـinput
                        try:
                            await page.evaluate("""
                                () => {
                                    const cb = document.querySelector('input[type=checkbox]');
                                    if (cb) { cb.click(); return true; }
                                    return false;
                                }
                            """)
                            log.info("  ✅ JS click مباشر على input[checkbox]")
                            clicked_chk = True
                        except Exception as e:
                            log.warning(f"  ⚠️ فشل جميع محاولات النقر على الـcheckbox: {e}")

                    await human_delay(1.5, 2.5)
                    log.info("  ✅ تم تعليم خيار المحاكم الابتدائية")
                else:
                    log.info("  ✅ خيار المحاكم الابتدائية مُعلَّم مسبقاً")

                # لقطة شاشة بعد تعليم الـcheckbox (في كلتا الحالتين)
                chk_screenshot = SCREENSHOTS_DIR / f"checkbox_{session_id}.png"
                await page.screenshot(path=str(chk_screenshot), full_page=True)
                result["screenshots"].append(str(chk_screenshot))
                log.info(f"📸 لقطة بعد الـcheckbox: {chk_screenshot}")

                # ── اختيار المحكمة الابتدائية من القائمة المنبثقة ──
                if primary_court:
                    await human_delay(1.0, 2.0)
                    # محاولة إيجاد قائمة المحاكم الابتدائية المنبثقة
                    pi_found = False
                    for pi_sel in SELECTORS["primary_court_select"]:
                        try:
                            pi_el = await page.query_selector(pi_sel)
                            if pi_el and await pi_el.is_visible():
                                await select_pdropdown(page, pi_sel, primary_court, "المحكمة الابتدائية")
                                pi_found = True
                                break
                        except Exception:
                            continue

                    if not pi_found:
                        # محاولة اكتشاف أي p-dropdown ظهر حديثاً
                        log.info("  🔍 اكتشاف قائمة المحاكم الابتدائية تلقائياً...")
                        all_dropdowns = await page.query_selector_all("p-dropdown")
                        log.info(f"  📋 عدد القوائم المنسدلة في الصفحة: {len(all_dropdowns)}")
                        for i, dd in enumerate(all_dropdowns):
                            try:
                                fc = await dd.get_attribute("formcontrolname")
                                is_vis = await dd.is_visible()
                                log.info(f"  [{i}] formcontrolname={fc} visible={is_vis}")
                                if is_vis and fc and fc != "tribunal":
                                    log.info(f"  🎯 محاولة p-dropdown[formcontrolname='{fc}']")
                                    await select_pdropdown(page, f"p-dropdown[formcontrolname='{fc}']", primary_court, f"المحكمة الابتدائية ({fc})")
                                    pi_found = True
                                    break
                            except Exception:
                                continue

                        if not pi_found:
                            log.warning("  ⚠️ لم يتم إيجاد قائمة المحاكم الابتدائية")
            except Exception as e:
                log.warning(f"  ⚠️ فشل اختيار المحكمة الابتدائية: {e}")

        # ── الخطوة 5: التقاط طلبات الشبكة والضغط على البحث ──
        api_responses = []

        async def capture_response(response):
            url = response.url
            if any(k in url.lower() for k in ["fn.aspx", "api", "search", "affaire", "dossier", "suivi", "juri"]):
                try:
                    body = await response.text()
                    api_responses.append({
                        "url": url,
                        "status": response.status,
                        "body": body[:3000],
                    })
                    log.info(f"  📡 API: {response.status} {url[:80]}")
                except Exception:
                    pass

        page.on("response", capture_response)

        btn_el, btn_sel = await find_element(page, SELECTORS["search_button"], "زر البحث")
        if not btn_el:
            result["status"] = "search_button_not_found"
            result["error"] = "لم يتم العثور على زر البحث"
            return result

        log.info("🖱️ Clicking search...")
        await btn_el.click()
        await human_delay(2, 4)

        # ── الخطوة 6: انتظار النتائج ──
        log.info("⏳ Waiting for results...")
        await wait_for_angular(page, timeout=30000)
        await human_delay(2, 3)

        # لقطة شاشة فورية بعد البحث
        post_search_screenshot = SCREENSHOTS_DIR / f"post_search_{session_id}.png"
        await page.screenshot(path=str(post_search_screenshot), full_page=True)
        result["screenshots"].append(str(post_search_screenshot))
        log.info(f"📸 Post-search screenshot: {post_search_screenshot}")

        # تسجيل محتوى الصفحة للتشخيص
        page_text = await page.evaluate("() => document.body.innerText")
        log.info(f"📄 Page text (first 500 chars): {page_text[:500]}")

        results_found = False
        for sel in SELECTORS["results_container"]:
            try:
                await page.wait_for_selector(sel, timeout=5000, state="visible")
                results_found = True
                log.info(f"  ✅ Results: {sel}")
                break
            except Exception:
                continue

        # تحقق من "لا توجد نتائج"
        for sel in SELECTORS["no_results"]:
            try:
                el = await page.query_selector(sel)
                if el and await el.is_visible():
                    result["status"] = "no_results"
                    result["error"] = "لم يتم العثور على الملف في قاعدة البيانات"
                    log.info("❌ No results found")
                    return result
            except Exception:
                continue

        await human_delay(1, 2)

        # ── الخطوة 7: لقطة شاشة النتائج ──
        results_screenshot = SCREENSHOTS_DIR / f"results_{session_id}.png"
        await page.screenshot(path=str(results_screenshot), full_page=True)
        result["screenshots"].append(str(results_screenshot))
        log.info(f"📸 Results screenshot: {results_screenshot}")

        # ── الخطوة 8: استخراج البيانات ──
        log.info("📊 Extracting data...")

        # استخراج بطاقة الملف من الصفحة — نهج شامل متعدد الطبقات
        case_card = await page.evaluate("""() => {
            const card = {};

            // ── الطبقة 1: جميع الجداول HTML (table/th/td) ──
            document.querySelectorAll('table').forEach(table => {
                table.querySelectorAll('tr').forEach(row => {
                    const cells = Array.from(row.querySelectorAll('th, td'));
                    for (let i = 0; i < cells.length - 1; i++) {
                        const isLabel = cells[i].tagName === 'TH' ||
                            cells[i].classList.contains('label') ||
                            cells[i].classList.contains('key');
                        const isVal = cells[i+1].tagName === 'TD' ||
                            cells[i+1].classList.contains('value');
                        if (isLabel && isVal) {
                            const key = cells[i].textContent.trim().replace(/\\s+/g,'');
                            const val = cells[i+1].textContent.trim().replace(/\\s+/g,' ');
                            if (key && val && !card[key]) card[key] = val;
                        }
                    }
                    // أيضاً: صفوف th ← td بالتتالي
                    const ths = row.querySelectorAll('th');
                    const tds = row.querySelectorAll('td');
                    ths.forEach((th, i) => {
                        const key = th.textContent.trim().replace(/\\s+/g,'');
                        const val = tds[i] ? tds[i].textContent.trim().replace(/\\s+/g,' ') : '';
                        if (key && val && !card[key]) card[key] = val;
                    });
                });
            });

            // ── الطبقة 2: Angular Material / PrimeNG divs ──
            const labelSelectors = [
                '.label', '.key', '[class*="label"]', '[class*="header"]',
                'mat-label', '.mat-label', 'p-header', '.p-header',
                'td.title', 'td.head', '.field-label', '.info-label'
            ];
            labelSelectors.forEach(sel => {
                document.querySelectorAll(sel).forEach(label => {
                    const key = label.textContent.trim().replace(/\\s+/g,'');
                    const next = label.nextElementSibling || label.parentElement?.nextElementSibling;
                    if (next && key && key.length < 50) {
                        const val = next.textContent.trim().replace(/\\s+/g,' ');
                        if (val && !card[key]) card[key] = val;
                    }
                });
            });

            // ── الطبقة 3: مسح نصي لأنماط المسمى العربي الشائعة في mahakim.ma ──
            const knownLabels = [
                'المحكمة', 'رقمالملفبالمحكمة', 'الرقمالوطنيللملف',
                'نوعالملف', 'الشعبة', 'الموضوع', 'تاريخالتسجيل',
                'آخرحكم', 'آخرقرار', 'آخرجلسة', 'نوعالمشاركة',
                'المشتكيبه', 'حالةالملف', 'الساعة', 'القاعة',
                'ساعةالجلسة', 'قاعةالجلسة', 'رقمالقاعة'
            ];

            // مسح كل العناصر ذات المحتوى القصير كعناوين
            document.querySelectorAll('div, span, p, li, td, dd, dt').forEach(el => {
                if (el.children.length > 3) return; // تجاهل العناصر المعقدة
                const rawText = el.textContent.trim();
                const compactKey = rawText.replace(/\\s+/g,'');
                if (knownLabels.includes(compactKey) || knownLabels.some(l => compactKey.startsWith(l))) {
                    const next = el.nextElementSibling;
                    if (next && !card[compactKey]) {
                        const val = next.textContent.trim().replace(/\\s+/g,' ');
                        if (val && val.length < 200) card[compactKey] = val;
                    }
                }
            });

            // ── الطبقة 4: مسح النص الكامل بالـregex لأنماط "مسمى: قيمة" ──
            const fullText = document.body.innerText || '';
            const labelRe = /(المحكمة|رقم الملف بالمحكمة|الرقم الوطني للملف|نوع الملف|الشعبة|الموضوع|تاريخ التسجيل|آخر حكم\\s*\\/\\s*القرار|آخر جلسة|نوع المشاركة|حالة الملف|الساعة|القاعة|ساعة الجلسة|قاعة الجلسة|رقم القاعة)\\s*:?\\s*([^\\n]{1,100})/g;
            let m;
            while ((m = labelRe.exec(fullText)) !== null) {
                const key = m[1].trim().replace(/\\s+/g,'');
                const val = m[2].trim();
                if (!card[key] && val.length > 1) card[key] = val;
            }

            return card;
        }""")

        # استخراج جدول الإجراءات بأعمدة عربية محددة
        procedures = await page.evaluate("""() => {
            const tables = document.querySelectorAll('table, mat-table, .mat-table');
            const allProcs = [];

            tables.forEach(table => {
                const headers = [];
                const headerRow = table.querySelector('thead tr, mat-header-row, .mat-header-row');
                if (headerRow) {
                    headerRow.querySelectorAll('th, mat-header-cell, .mat-header-cell').forEach(h => {
                        headers.push(h.textContent.trim());
                    });
                }
                // Only process if has Arabic procedure-like headers
                const isProcsTable = headers.some(h =>
                    h.includes('إجراء') || h.includes('قرار') || h.includes('جلسة') || h.includes('تاريخ') ||
                    h.includes('الساعة') || h.includes('القاعة')
                );
                if (!isProcsTable && headers.length > 0) return;

                const rows = table.querySelectorAll('tbody tr, mat-row, .mat-row');
                rows.forEach(row => {
                    const cells = row.querySelectorAll('td, mat-cell, .mat-cell');
                    if (cells.length === 0) return;
                    const rowData = {};
                    cells.forEach((cell, i) => {
                        const key = headers[i] || `col_${i}`;
                        rowData[key] = cell.textContent.trim().replace(/\\s+/g, ' ');
                    });
                    if (Object.values(rowData).some(v => v !== '')) {
                        allProcs.push(rowData);
                    }
                });
            });

            return allProcs;
        }""")

        # ── الخطوة 8b: النقر على تاب "لائحة الأطراف" لاستخراج الأطراف ──
        raw_parties_from_tab: list[dict] = []
        try:
            # البحث عن تاب الأطراف بأسماء مختلفة محتملة
            party_tab = None
            party_tab_selectors = [
                "text=لائحة الأطراف",
                "text=الأطراف",
                "[aria-label*='الأطراف']",
                ".p-tabview-nav li:has-text('الأطراف')",
                "li.p-tabview-header:has-text('الأطراف')",
                "a:has-text('الأطراف')",
                "button:has-text('الأطراف')",
                "span:has-text('لائحة الأطراف')",
            ]
            for sel in party_tab_selectors:
                try:
                    el = await page.query_selector(sel)
                    if el and await el.is_visible():
                        party_tab = el
                        log.info(f"  ✅ وجد تاب الأطراف بـ: {sel}")
                        break
                except:
                    continue

            if party_tab:
                await party_tab.click()
                await asyncio.sleep(2)
                await wait_for_angular(page, timeout=8000)
                log.info("  ✅ تم النقر على تاب الأطراف")

                # استخراج الأطراف من الجدول
                raw_parties_from_tab = await page.evaluate("""() => {
                    const results = [];
                    const seen = new Set();

                    // ── طريقة 1: جدول بعناوين أعمدة ──
                    const tables = document.querySelectorAll('table, .p-datatable');
                    tables.forEach(table => {
                        const headers = [];
                        const headerRow = table.querySelector('thead tr, .p-datatable-thead tr');
                        if (headerRow) {
                            headerRow.querySelectorAll('th').forEach(h => headers.push(h.textContent.trim()));
                        }
                        // فحص إذا كان جدول الأطراف
                        const isPartyTable = headers.some(h =>
                            h.includes('الاسم') || h.includes('الطرف') || h.includes('الصفة') || h.includes('المدعي') || h.includes('دور')
                        );
                        if (!isPartyTable && headers.length > 0) return;

                        const rows = table.querySelectorAll('tbody tr, .p-datatable-tbody tr');
                        rows.forEach(row => {
                            const cells = Array.from(row.querySelectorAll('td'));
                            if (cells.length < 2) return;
                            const rowData = {};
                            cells.forEach((cell, i) => {
                                rowData[headers[i] || `col_${i}`] = cell.textContent.trim().replace(/\\s+/g, ' ');
                            });
                            const name = rowData['الاسم'] || rowData['اسم الطرف'] || rowData['col_0'] || '';
                            const role = rowData['الصفة'] || rowData['دور الطرف'] || rowData['col_1'] || '';
                            const key = (name + role).trim();
                            if (name && name.length > 2 && !seen.has(key)) {
                                seen.add(key);
                                results.push({ name: name.trim(), role: role.trim(), raw: rowData });
                            }
                        });
                    });

                    // ── طريقة 2: البحث في أي حاوية تعرض الأطراف ──
                    if (results.length === 0) {
                        const roleKeywords = ['مدخل', 'مدخل في الدعوى', 'مدعي', 'مدعى عليه', 'مستأنف', 'مستأنف عليه', 'متهم', 'مشتكي', 'مشتكى به', 'طاعن', 'مطعون ضده', 'متدخل', 'طرف'];
                        document.querySelectorAll('div, li, tr, p').forEach(el => {
                            if (el.children.length > 5) return;
                            const text = el.textContent.trim().replace(/\\s+/g, ' ');
                            const hasRole = roleKeywords.some(kw => text.includes(kw));
                            if (hasRole && text.length > 5 && text.length < 200 && !seen.has(text)) {
                                seen.add(text);
                                // حاول استخراج الاسم والصفة
                                let role = '', name = text;
                                for (const kw of roleKeywords) {
                                    if (text.includes(kw)) { role = kw; break; }
                                }
                                results.push({ name: text, role: role, raw: {} });
                            }
                        });
                    }

                    return results;
                }""")

                log.info(f"  👥 الأطراف من التاب: {len(raw_parties_from_tab)} طرف")
                for p in raw_parties_from_tab:
                    log.info(f"    - {p.get('name','?')} | {p.get('role','?')}")

                # ارجع لتاب الإجراءات
                try:
                    proc_tab = await page.query_selector("text=لائحة الإجراءات")
                    if not proc_tab:
                        proc_tab = await page.query_selector(".p-tabview-nav li:first-child a")
                    if proc_tab:
                        await proc_tab.click()
                        await asyncio.sleep(1)
                except:
                    pass
            else:
                log.warning("  ⚠️ لم يُعثر على تاب الأطراف — سيتم البحث في النص العام")
        except Exception as e:
            log.warning(f"  ⚠️ خطأ في استخراج تاب الأطراف: {e}")

        # الأطراف كقائمة أسماء بسيطة (للتوافق مع الكود القديم)
        parties = [p["name"] for p in raw_parties_from_tab]

        # تحليل case_card لاستخراج حقول محددة — مع دعم المطابقة بدون مسافات
        def find_card_field(card: dict, *keys) -> str:
            for k in keys:
                k_c = k.replace(" ", "")
                for card_key, val in card.items():
                    ck_c = card_key.replace(" ", "")
                    # مطابقة آمنة: متساوية أو أحدهما بادئة الآخر
                    if (ck_c == k_c or
                            ck_c.startswith(k_c) or
                            k_c.startswith(ck_c)):
                        if isinstance(val, str) and val.strip():
                            return val.strip()
            return ""

        structured_case = {
            "court":             find_card_field(case_card, "المحكمة"),
            "case_number_court": find_card_field(case_card, "رقم الملف بالمحكمة", "رقمالملفبالمحكمة"),
            "national_number":   find_card_field(case_card, "الرقم الوطني للملف", "الرقمالوطنيللملف"),
            "case_type":         find_card_field(case_card, "نوع الملف", "نوعالملف"),
            "department":        find_card_field(case_card, "الشعبة"),
            "subject":           find_card_field(case_card, "الموضوع"),
            "registration_date": find_card_field(case_card, "تاريخ التسجيل", "تاريخالتسجيل"),
            "last_judgment":     find_card_field(case_card, "آخر حكم", "آخرحكم", "آخر قرار"),
            "participation_type": find_card_field(case_card, "نوع المشاركة", "نوعالمشاركة"),
            "session_time":      find_card_field(case_card, "الساعة", "ساعة الجلسة", "ساعةالجلسة"),
            "court_room":        find_card_field(case_card, "القاعة", "قاعة الجلسة", "قاعةالجلسة", "رقم القاعة"),
        }

        # ── استخراج الساعة والقاعة من آخر إجراء يحتوي على جلسة مقبلة ──
        def find_proc_field(proc: dict, *keys) -> str:
            for k in keys:
                for pk, pv in proc.items():
                    if k in pk and pv and str(pv).strip():
                        return str(pv).strip()
            return ""

        next_session_time = structured_case.get("session_time", "")
        next_session_room = structured_case.get("court_room", "")

        # ابحث في آخر إجراء يحتوي جلسة مقبلة
        for proc in reversed(procedures):
            t = find_proc_field(proc, "الساعة", "ساعة")
            r = find_proc_field(proc, "القاعة", "قاعة")
            if t and not next_session_time:
                next_session_time = t
            if r and not next_session_room:
                next_session_room = r
            if next_session_time and next_session_room:
                break

        if next_session_time:
            log.info(f"  🕐 الساعة: {next_session_time}")
        if next_session_room:
            log.info(f"  🏛️ القاعة: {next_session_room}")

        # ── استخراج بطاقة الملف من استجابة CarteDossier API مباشرة ──
        api_case_card: dict = {}
        for resp in api_responses:
            url_lower = resp.get("url", "").lower()
            if "cartedossier" in url_lower or "carte_dossier" in url_lower:
                try:
                    import json as _json
                    body = resp.get("body", "")
                    api_data = _json.loads(body)
                    # الاستجابة قد تكون list أو dict
                    if isinstance(api_data, list) and api_data:
                        api_data = api_data[0]
                    if isinstance(api_data, dict):
                        api_case_card = api_data
                        log.info(f"  ✅ CarteDossier API: {list(api_data.keys())[:8]}")
                except Exception as e:
                    log.warning(f"  ⚠️ فشل تحليل CarteDossier: {e}")

        # أضف raw_api للـ structured_case إذا وجد (كمرجع فقط)
        structured_case["raw_api"] = api_case_card if api_case_card else {}
        if api_case_card:
            log.info(f"  ℹ️ CarteDossier API متاح (مشفر) — البيانات من DOM")

        # ── بناء أطراف منظّمة بأدوارهم — من تاب لائحة الأطراف ──
        structured_parties = []
        participation_type = structured_case.get("participation_type", "")

        def map_role_to_type(role_text: str) -> str:
            """تحويل النص العربي للصفة إلى قيمة party_type"""
            r = role_text.strip()
            # مدخل في الدعوى (إدخال جبري) — يُفحص أولاً
            if any(kw in r for kw in ["مدخل", "أُدخل", "ادخل", "إدخال"]):
                return "joined_party"
            # مدعى عليه / مستأنف عليه (تحتوي على "عليه" لذا تُفحص قبل "مدعي")
            if any(kw in r for kw in ["مدعى عليه", "مدعو عليه", "مستأنف عليه", "مطعون ضده", "مشتكى به", "متهم", "مطلوب"]):
                return "defendant"
            if any(kw in r for kw in ["مدعي", "طاعن", "مشتكي", "طالب"]) and "عليه" not in r:
                return "plaintiff"
            if "مستأنف" in r and "عليه" not in r:
                return "plaintiff"
            if any(kw in r for kw in ["محامي", "أستاذ", "ذ.", "مؤازر", "نائب"]):
                return "lawyer"
            if any(kw in r for kw in ["متدخل", "تدخل"]):
                return "intervener"
            return "other"

        if raw_parties_from_tab:
            for i, p in enumerate(raw_parties_from_tab):
                name = p.get("name", "").strip()
                role = p.get("role", "").strip()
                # تحقق أن الاسم ليس مجرد دور أو كلمة قصيرة
                if not name or len(name) < 3:
                    continue
                # إذا كان الاسم يحتوي على الدور ضمنياً، استخرجه
                party_type = map_role_to_type(role) if role else map_role_to_type(name)
                structured_parties.append({
                    "name": name,
                    "party_type": party_type,
                    "role_label": role,
                    "sort_order": i,
                })
        elif parties:
            # احتياط: إذا لم يجد تاب الأطراف، استخدم الأسماء المُستخرجة
            for i, name in enumerate(parties):
                ptype = map_role_to_type(name)
                structured_parties.append({
                    "name": name,
                    "party_type": ptype,
                    "role_label": "",
                    "sort_order": i,
                })

        result["procedures"] = procedures
        result["case_info"] = case_card
        result["case_card"] = structured_case
        result["parties"] = parties
        result["structured_parties"] = structured_parties
        result["participation_type"] = participation_type
        result["next_session_time"] = next_session_time or ""
        result["next_session_room"] = next_session_room or ""
        result["api_responses"] = api_responses
        result["status"] = "success" if (procedures or case_card or api_case_card) else "no_data_extracted"

        # تاريخ الجلسة القادمة + الوقت المدمج مع التاريخ
        # نقارن بالتاريخ فقط (بدون وقت) لتضمين جلسات اليوم
        import re as _re
        today_str = datetime.now().strftime("%Y-%m-%d")
        embedded_time = ""
        for proc in procedures:
            for val in proc.values():
                if val and "/" in str(val) and len(str(val)) >= 8:
                    try:
                        trimmed = str(val).strip()
                        space_idx = trimmed.find(" ")
                        date_part = trimmed[:space_idx] if space_idx > 0 else trimmed
                        after_date = trimmed[space_idx+1:].strip() if space_idx > 0 else ""
                        parts = date_part.split("/")
                        if len(parts) == 3 and len(parts[2]) == 4:
                            candidate = f"{parts[2]}-{parts[1].zfill(2)}-{parts[0].zfill(2)}"
                            if candidate >= today_str:
                                if not result["next_session_date"] or candidate < result["next_session_date"]:
                                    result["next_session_date"] = candidate
                                    # استخرج الوقت المدمج مع التاريخ "DD/MM/YYYY HH:MM"
                                    if not embedded_time and after_date and _re.match(r'^\d{1,2}:\d{2}', after_date):
                                        m = _re.match(r'^(\d{1,2}:\d{2})', after_date)
                                        if m:
                                            embedded_time = m.group(1)
                    except (ValueError, IndexError):
                        pass
        # إذا لم نجد ساعة من case_card/procedures، نستخدم الوقت المدمج مع التاريخ
        if not next_session_time and embedded_time:
            next_session_time = embedded_time
        # بحث إضافي: وقت الجلسة كقيمة مستقلة بصيغة HH:MM
        if not next_session_time:
            for proc in reversed(procedures):
                for k, v in proc.items():
                    sv = str(v).strip() if v else ""
                    if sv and _re.match(r'^\d{1,2}:\d{2}$', sv) and '/' not in sv:
                        if not next_session_time:
                            next_session_time = sv
                    if not next_session_room and ("القاعة" in k or "قاعة" in k) and sv:
                        next_session_room = sv
                if next_session_time:
                    break

        # حدّث النتيجة بالقيم المحسوبة
        result["next_session_time"] = next_session_time or ""
        result["next_session_room"] = next_session_room or ""

        log.info(f"✅ Done: {len(procedures)} procedures, card fields={len(case_card)} | next={result['next_session_date']}")

    except Exception as e:
        result["status"] = "error"
        result["error"] = str(e)
        log.error(f"❌ Error: {e}", exc_info=True)
        try:
            err_screenshot = SCREENSHOTS_DIR / f"error_{session_id}.png"
            await page.screenshot(path=str(err_screenshot), full_page=True)
            result["screenshots"].append(str(err_screenshot))
        except Exception:
            pass

    return result


async def run_search_with_retry(
    numero: str,
    code: str,
    annee: str,
    court: str = "",
    primary_court: str = "",
    search_primary: bool = False,
    use_proxy: bool = False,
    retries: int = MAX_RETRIES,
    session_id: str = "",
) -> dict:
    """تشغيل البحث مع إعادة المحاولة"""
    pw = browser = context = page = None
    result = {}

    try:
        pw, browser, context, page = await create_browser_context(use_proxy=use_proxy)

        for attempt in range(1, retries + 1):
            log.info(f"── Attempt {attempt}/{retries} ──")
            result = await search_case(
                page, numero, code, annee, court,
                primary_court=primary_court,
                search_primary=search_primary,
                session_id=session_id,
            )

            if result.get("status") in ("success", "no_results", "no_data_extracted"):
                break

            if attempt < retries:
                wait = random.uniform(5, 15) * attempt
                log.info(f"⏳ Retry in {wait:.0f}s (backoff)...")
                await asyncio.sleep(wait)
                try:
                    await page.reload(wait_until="domcontentloaded", timeout=TIMEOUT_MS)
                    await human_delay(2, 4)
                except Exception:
                    # أعد إنشاء الصفحة إذا فشل إعادة التحميل
                    try:
                        page = await context.new_page()
                    except Exception:
                        pass

    finally:
        for obj in [browser, pw]:
            if obj:
                try:
                    await obj.close()
                except Exception:
                    pass

    return result


# ── Webhook ───────────────────────────────────────────────────────

async def send_webhook(webhook_url: str, payload: dict):
    """إرسال النتائج إلى webhook URL"""
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(webhook_url, json=payload)
            log.info(f"📬 Webhook {resp.status_code}: {webhook_url[:60]}")
    except Exception as e:
        log.error(f"❌ Webhook failed: {e}")


async def background_search(
    numero: str,
    code: str,
    annee: str,
    court: str,
    primary_court: str,
    search_primary: bool,
    webhook_url: str,
    case_id: Optional[str],
    use_proxy: bool,
):
    """بحث في الخلفية مع إرسال نتائج للـ webhook"""
    session_id = str(uuid.uuid4())[:8]
    result = await run_search_with_retry(
        numero, code, annee, court,
        primary_court=primary_court,
        search_primary=search_primary,
        use_proxy=use_proxy,
        session_id=session_id,
    )

    payload = {
        "case_id": case_id,
        "case_number": f"{numero}/{code}/{annee}",
        "session_id": session_id,
        **result,
    }
    # حذف لقطات الشاشة من payload (كبيرة جداً)
    payload.pop("api_responses", None)

    await send_webhook(webhook_url, payload)


# ── FastAPI ───────────────────────────────────────────────────────

app = FastAPI(
    title="Mahakim.ma API Proxy",
    description="بروكسي API لبوابة محاكم المغربية — Playwright Stealth",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health():
    """التحقق من حالة السيرفر"""
    return {
        "status": "ok",
        "service": "mahakim-proxy",
        "timestamp": datetime.now().isoformat(),
        "gas_bridge_configured": bool(GAS_BRIDGE_URL),
        "gas_bridge_url_preview": GAS_BRIDGE_URL[:60] + "..." if GAS_BRIDGE_URL else None,
        "proxy_enabled": USE_PROXY,
        "proxy_server": PROXY_SERVER if USE_PROXY else None,
        "screenshots_dir": str(SCREENSHOTS_DIR),
        "max_retries": MAX_RETRIES,
        "timeout_ms": TIMEOUT_MS,
    }


@app.get("/api/gas-status")
async def gas_status():
    """حالة اتصال GAS Bridge"""
    if not GAS_BRIDGE_URL:
        return {
            "configured": False,
            "message": "GAS_BRIDGE_URL غير مضبوط — أضفه في إعدادات Secrets",
        }
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            r = await client.post(
                GAS_BRIDGE_URL,
                json={"action": "ping"},
                headers={"Content-Type": "application/json"},
            )
        data = r.json() if r.status_code == 200 else {}
        return {"configured": True, "reachable": r.status_code == 200, "http_status": r.status_code, "response": data}
    except Exception as e:
        return {"configured": True, "reachable": False, "error": str(e)}


@app.post("/api/gas-diagnose")
async def gas_diagnose():
    """تشخيص وصول GAS لـ mahakim.ma"""
    if not GAS_BRIDGE_URL:
        raise HTTPException(status_code=400, detail="GAS_BRIDGE_URL غير مضبوط")
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            r = await client.post(
                GAS_BRIDGE_URL,
                json={"action": "diagnose"},
                headers={"Content-Type": "application/json"},
            )
        return r.json()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/diagnose")
async def diagnose():
    """تشخيص الاتصال بموقع محاكم.ma مع لقطة شاشة"""
    log.info("🔬 Running diagnostics...")
    session_id = f"diag_{int(time.time())}"
    pw = browser = context = page = None
    diag = {
        "timestamp": datetime.now().isoformat(),
        "mahakim_url": MAHAKIM_URL,
        "use_proxy": USE_PROXY,
        "steps": [],
        "screenshot_path": None,
        "screenshot_base64": None,
        "page_title": None,
        "angular_detected": False,
        "input_fields": [],
        "antibot_detected": False,
        "error": None,
    }

    try:
        diag["steps"].append("إنشاء المتصفح...")
        pw, browser, context, page = await create_browser_context(use_proxy=USE_PROXY)
        diag["steps"].append("✅ متصفح جاهز")

        diag["steps"].append("فتح الموقع...")
        await page.goto(MAHAKIM_URL, wait_until="domcontentloaded", timeout=30000)
        await human_delay(2, 3)
        diag["steps"].append("✅ الموقع مفتوح")

        diag["page_title"] = await page.title()

        # كشف Angular
        try:
            await page.wait_for_function(
                "() => !!window.getAllAngularTestabilities",
                timeout=10000,
            )
            diag["angular_detected"] = True
            diag["steps"].append("✅ Angular مكتشف")
        except Exception:
            diag["steps"].append("⚠️ Angular غير مكتشف")

        # انتظار Angular stability الكاملة
        await wait_for_angular(page, timeout=20000)
        await human_delay(3, 5)  # وقت إضافي لتحميل المكوّنات

        diag["page_title"] = await page.title()

        # كشف Bot protection
        diag["antibot_detected"] = await check_antibot(page)
        if diag["antibot_detected"]:
            diag["steps"].append("❌ حماية من البوتات مكتشفة!")
        else:
            diag["steps"].append("✅ لا يوجد تحدي من البوتات")

        # محاولة انتظار ظهور حقول الإدخال (حتى 15 ثانية)
        try:
            await page.wait_for_selector(
                "input, select, mat-select, p-dropdown, .p-dropdown",
                timeout=15000,
                state="visible",
            )
            diag["steps"].append("✅ حقول الإدخال ظهرت")
        except Exception:
            diag["steps"].append("⚠️ لم تظهر حقول الإدخال في الوقت المحدد")

        # جمع حقول الإدخال
        inputs = await page.query_selector_all(
            "input, select, mat-select, p-dropdown, .p-dropdown, textarea"
        )
        for inp in inputs[:15]:
            try:
                tag = await inp.evaluate("el => el.tagName")
                attrs = await inp.evaluate("""el => {
                    const a = {};
                    for (const attr of el.attributes) a[attr.name] = attr.value;
                    return a;
                }""")
                is_vis = await inp.is_visible()
                diag["input_fields"].append({
                    "tag": tag.lower(),
                    "attrs": attrs,
                    "visible": is_vis,
                })
            except Exception:
                pass

        diag["steps"].append(f"✅ {len(diag['input_fields'])} حقول إدخال مرصودة")

        # لقطة شاشة
        screenshot_path = SCREENSHOTS_DIR / f"{session_id}.png"
        await page.screenshot(path=str(screenshot_path), full_page=True)
        diag["screenshot_path"] = str(screenshot_path)

        # تحويل إلى Base64 للعرض المباشر
        with open(screenshot_path, "rb") as f:
            diag["screenshot_base64"] = base64.b64encode(f.read()).decode()

        diag["steps"].append(f"📸 لقطة شاشة: {screenshot_path.name}")

    except Exception as e:
        diag["error"] = str(e)
        diag["steps"].append(f"❌ خطأ: {e}")
        log.error(f"Diagnose error: {e}", exc_info=True)

    finally:
        for obj in [browser, pw]:
            if obj:
                try:
                    await obj.close()
                except Exception:
                    pass

    return diag


@app.post("/api/search")
async def search(req: SearchRequest):
    """
    البحث المتزامن عن ملف قضائي
    
    المدخلات:
    - numero: رقم الملف
    - code: رمز نوع القضية (مثلاً 1401)
    - annee: السنة
    - court: المحكمة (اختياري)
    - webhook_url: URL لإرسال النتائج (اختياري)
    - case_id: معرف القضية (للـ webhook)
    - use_proxy: استخدام WARP proxy (اختياري، يتجاوز الإعداد العام)
    """
    session_id = str(uuid.uuid4())[:8]

    # ── الأولوية: GAS Bridge (يعمل من أي IP) ──
    if GAS_BRIDGE_URL:
        try:
            log.info(f"[GAS] 🚀 Using GAS Bridge for {req.numero}/{req.code}/{req.annee}")
            result = await call_gas_bridge(
                numero=req.numero,
                code=req.code,
                annee=req.annee,
                court=req.court or "",
                primary_court=req.primary_court or "",
                search_primary=req.search_primary or bool(req.primary_court),
            )
            log.info(f"[GAS] ✅ Success: {len(result.get('procedures', []))} procedures")
            if req.webhook_url and result.get("status") == "success":
                asyncio.create_task(send_webhook(req.webhook_url, {
                    "case_id": req.case_id,
                    "case_number": f"{req.numero}/{req.code}/{req.annee}",
                    "session_id": session_id,
                    **{k: v for k, v in result.items() if k not in ("api_responses",)},
                }))
            return result
        except Exception as e:
            log.error(f"[GAS] ❌ Bridge failed: {e} — falling back to Playwright")
            # لا نوقف — نحاول Playwright كاحتياطي

    # ── احتياطي: Playwright (يحتاج IP مغربي أو بروكسي) ──
    use_proxy = req.use_proxy if req.use_proxy is not None else USE_PROXY
    result = await run_search_with_retry(
        numero=req.numero,
        code=req.code,
        annee=req.annee,
        court=req.court or "",
        primary_court=req.primary_court or "",
        search_primary=req.search_primary or bool(req.primary_court),
        use_proxy=use_proxy,
        session_id=session_id,
    )

    # إرسال webhook إذا طُلب
    if req.webhook_url and result.get("status") in ("success", "no_results"):
        payload = {
            "case_id": req.case_id,
            "case_number": f"{req.numero}/{req.code}/{req.annee}",
            "session_id": session_id,
            **{k: v for k, v in result.items() if k not in ("api_responses", "dom_snapshot")},
        }
        asyncio.create_task(send_webhook(req.webhook_url, payload))

    # حذف البيانات الكبيرة من الاستجابة المباشرة
    result.pop("api_responses", None)
    result.pop("dom_snapshot", None)

    return result


@app.post("/api/search/async")
async def search_async(req: AsyncSearchRequest, background_tasks: BackgroundTasks):
    """
    البحث غير المتزامن — يُعيد فوراً ويرسل النتائج للـ webhook
    
    مطلوب: webhook_url
    """
    use_proxy = req.use_proxy if req.use_proxy is not None else USE_PROXY

    background_tasks.add_task(
        background_search,
        numero=req.numero,
        code=req.code,
        annee=req.annee,
        court=req.court or "",
        primary_court=req.primary_court or "",
        search_primary=req.search_primary or bool(req.primary_court),
        webhook_url=req.webhook_url,
        case_id=req.case_id,
        use_proxy=use_proxy,
    )

    return {
        "status": "queued",
        "message": f"البحث عن {req.numero}/{req.code}/{req.annee} جارٍ في الخلفية",
        "case_number": f"{req.numero}/{req.code}/{req.annee}",
        "webhook_url": req.webhook_url,
        "timestamp": datetime.now().isoformat(),
    }


@app.get("/api/screenshot/{filename}")
async def get_screenshot(filename: str):
    """عرض لقطة شاشة محفوظة"""
    # منع directory traversal
    safe_name = Path(filename).name
    path = SCREENSHOTS_DIR / safe_name

    if not path.exists():
        # ابحث عن أحدث ملف يبدأ بنفس الاسم
        matches = sorted(SCREENSHOTS_DIR.glob(f"{safe_name.split('.')[0]}*.png"), reverse=True)
        if matches:
            path = matches[0]
        else:
            raise HTTPException(status_code=404, detail="لقطة الشاشة غير موجودة")

    return FileResponse(str(path), media_type="image/png")


@app.get("/api/screenshots")
async def list_screenshots():
    """قائمة لقطات الشاشة المحفوظة"""
    files = sorted(SCREENSHOTS_DIR.glob("*.png"), key=lambda f: f.stat().st_mtime, reverse=True)
    return {
        "count": len(files),
        "screenshots": [
            {
                "name": f.name,
                "url": f"/api/screenshot/{f.name}",
                "size_kb": round(f.stat().st_size / 1024, 1),
                "created": datetime.fromtimestamp(f.stat().st_mtime).isoformat(),
            }
            for f in files[:20]
        ],
    }


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("SCRAPER_PORT", "8000"))
    uvicorn.run(app, host="0.0.0.0", port=port, log_level="info")
