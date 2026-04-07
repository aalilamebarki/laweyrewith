#!/usr/bin/env python3
"""
═══════════════════════════════════════════════════════════════════
محكمة النقض — عميل API مباشر (بدون HTML scraping)
https://juriscassation.cspj.ma/Decisions/RechercheDecisions
═══════════════════════════════════════════════════════════════════

النهج: DataTables JSON API + RSS polling
لا يوجد Playwright، لا يوجد BeautifulSoup

الاستخدام:
  python cassation_scraper.py --page 1 --limit 20
  python cassation_scraper.py --chamber CIVILE --year 2024 --limit 50
  python cassation_scraper.py --proxy socks5://127.0.0.1:4000 --rss
  python cassation_scraper.py --test

المخرجات: JSON إلى stdout  |  السجلات إلى stderr
"""

from __future__ import annotations

import argparse
import json
import logging
import re
import sys
import time
import random
from datetime import datetime
from typing import Optional
from urllib.parse import urljoin
import xml.etree.ElementTree as ET

import requests

# ── الثوابت ──────────────────────────────────────────────────────

BASE_URL     = "https://juriscassation.cspj.ma"
SEARCH_PAGE  = "/Decisions/RechercheDecisions"

# نقاط API المحتملة (DataTables — POST)
API_CANDIDATES = [
    "/Decisions/RechercheDecisions",          # نفس الصفحة (GET=عرض, POST=بيانات)
    "/Decisions/GetDecisions",
    "/Decisions/SearchDecisions",
    "/Decisions/DecisionsList",
    "/Decisions/GetDecisionsList",
    "/Decisions/AjaxHandler",
    "/api/decisions/search",
]

# مصادر RSS المحتملة
RSS_CANDIDATES = [
    "/Decisions/Rss",
    "/rss.xml",
    "/feed",
    "/ar/rss",
    "/Decisions/Feed",
    "/feed/decisions",
]

# رؤوس HTTP
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "ar,fr;q=0.9,en;q=0.7",
    "Accept-Encoding": "gzip, deflate, br",
    "Connection": "keep-alive",
    "DNT": "1",
}

TIMEOUT = 30

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
    stream=sys.stderr,
)
log = logging.getLogger("cassation-api")


# ── الغرف ────────────────────────────────────────────────────────

CHAMBERS: dict[str, list[str]] = {
    "civil":            ["CIVILE", "CIVIL", "المدنية", "مدني", "Civile", "Civil"],
    "criminal":         ["PÉNALE", "PENALE", "CRIMINELLE", "الجنائية", "جنائي", "Pénale"],
    "commercial":       ["COMMERCIALE", "COMMERCIAL", "التجارية", "تجاري", "Commerciale"],
    "social":           ["SOCIALE", "SOCIAL", "الاجتماعية", "اجتماعي", "Sociale"],
    "administrative":   ["ADMINISTRATIVE", "الإدارية", "إداري", "Administrative"],
    "family":           ["STATUT_PERSONNEL", "FAMILLE", "الأسرة", "أسري", "Famille"],
}

# قيمة إرسال الغرفة (أول قيمة في القائمة)
CHAMBER_VALUE: dict[str, str] = {k: v[0] for k, v in CHAMBERS.items()}


# ── دوال مساعدة ──────────────────────────────────────────────────

def make_session(proxy: Optional[str] = None) -> requests.Session:
    s = requests.Session()
    s.headers.update(HEADERS)
    if proxy:
        s.proxies = {"http": proxy, "https": proxy}
        log.info("Proxy: %s", proxy)
    adapter = requests.adapters.HTTPAdapter(max_retries=3)
    s.mount("https://", adapter)
    s.mount("http://", adapter)
    return s


def _get(session: requests.Session, path: str, **kwargs) -> Optional[requests.Response]:
    url = urljoin(BASE_URL, path)
    for attempt in range(3):
        try:
            resp = session.get(url, timeout=TIMEOUT, **kwargs)
            resp.raise_for_status()
            return resp
        except requests.exceptions.ConnectionError as exc:
            log.error("Connection error (%d/3): %s", attempt + 1, exc)
            if attempt == 2:
                return None
            time.sleep(random.uniform(2, 5))
        except requests.exceptions.Timeout:
            log.warning("Timeout (%d/3): %s", attempt + 1, url)
            time.sleep(random.uniform(3, 7))
        except requests.exceptions.HTTPError as exc:
            log.warning("HTTP %s for %s", exc.response.status_code, url)
            return None
        except requests.exceptions.RequestException as exc:
            log.error("Request error: %s", exc)
            return None
    return None


def _post(session: requests.Session, path: str, data: dict, **kwargs) -> Optional[requests.Response]:
    url = urljoin(BASE_URL, path)
    for attempt in range(3):
        try:
            resp = session.post(url, data=data, timeout=TIMEOUT, **kwargs)
            resp.raise_for_status()
            return resp
        except requests.exceptions.RequestException as exc:
            log.warning("POST error (%d/3) %s: %s", attempt + 1, url, exc)
            if attempt < 2:
                time.sleep(random.uniform(2, 5))
    return None


def _is_json(resp: requests.Response) -> bool:
    ct = resp.headers.get("Content-Type", "")
    return "json" in ct or resp.text.lstrip().startswith(("{", "["))


# ── جلب CSRF token إن وُجد ───────────────────────────────────────

def get_csrf_token(session: requests.Session) -> Optional[str]:
    resp = _get(session, SEARCH_PAGE)
    if not resp:
        return None
    # ASP.NET hidden input: __RequestVerificationToken
    m = re.search(
        r'<input[^>]+name=["\']__RequestVerificationToken["\'][^>]+value=["\']([^"\']+)["\']',
        resp.text,
    )
    if m:
        token = m.group(1)
        log.info("CSRF token found: %s…", token[:20])
        return token
    # Meta tag alternative
    m2 = re.search(
        r'<meta[^>]+name=["\']csrf-token["\'][^>]+content=["\']([^"\']+)["\']',
        resp.text,
    )
    if m2:
        return m2.group(1)
    return None


# ── بناء باراميترات DataTables ────────────────────────────────────

def build_datatables_payload(
    draw: int = 1,
    start: int = 0,
    length: int = 20,
    chamber: Optional[str] = None,
    year: Optional[int] = None,
    search: str = "",
    csrf_token: Optional[str] = None,
) -> dict:
    """
    بناء body طلب DataTables القياسي.
    يدعم أعمدة بديلة للموقع.
    """
    chamber_value = CHAMBER_VALUE.get(chamber or "", chamber or "")

    payload: dict = {
        "draw": draw,
        "start": start,
        "length": length,
        # DataTables columns (نجرب أسماء متعددة)
        "columns[0][data]": "RulingNumber",
        "columns[0][name]": "RulingNumber",
        "columns[0][searchable]": "true",
        "columns[0][orderable]": "true",
        "columns[0][search][value]": "",
        "columns[0][search][regex]": "false",
        "columns[1][data]": "FileNumber",
        "columns[1][name]": "FileNumber",
        "columns[1][searchable]": "true",
        "columns[1][orderable]": "true",
        "columns[1][search][value]": "",
        "columns[1][search][regex]": "false",
        "columns[2][data]": "RulingDate",
        "columns[2][name]": "RulingDate",
        "columns[2][searchable]": "true",
        "columns[2][orderable]": "true",
        "columns[2][search][value]": "",
        "columns[2][search][regex]": "false",
        "columns[3][data]": "Chamber",
        "columns[3][name]": "Chamber",
        "columns[3][searchable]": "true",
        "columns[3][orderable]": "false",
        "columns[3][search][value]": "",
        "columns[3][search][regex]": "false",
        "order[0][column]": "2",
        "order[0][dir]": "desc",
        "search[value]": search,
        "search[regex]": "false",
        # Filtres spécifiques au site
        "ChambreId": chamber_value,
        "Chambre": chamber_value,
        "AnneePrononce": str(year) if year else "",
        "Annee": str(year) if year else "",
        "annee": str(year) if year else "",
        "chambre": chamber_value,
    }

    if csrf_token:
        payload["__RequestVerificationToken"] = csrf_token

    return payload


# ── تحليل استجابة DataTables ─────────────────────────────────────

def _text(val: object) -> Optional[str]:
    if val is None:
        return None
    s = str(val).strip()
    # إزالة HTML tags إن وُجدت
    s = re.sub(r"<[^>]+>", " ", s).strip()
    return s if s else None


def parse_datatables_row(row: dict) -> dict:
    """تحويل صف DataTables إلى قرار موحّد."""

    def pick(*keys: str) -> Optional[str]:
        for k in keys:
            v = row.get(k) or row.get(k.lower()) or row.get(k.upper())
            if v:
                return _text(v)
        return None

    ruling_number = pick(
        "RulingNumber", "NumeroDecision", "NumeroArret", "Numero", "numero",
        "DecisionNumber", "rulingNumber", "NumeroDossier",
    )
    file_number = pick(
        "FileNumber", "NumeroDossier", "Dossier", "dossier", "fileNumber",
    )
    ruling_date = pick(
        "RulingDate", "DateDecision", "DateArret", "Date", "date", "rulingDate",
    )
    chamber = pick(
        "Chamber", "Chambre", "chambre", "ChambreLibelle", "chambreLibelle",
    )
    subject = pick(
        "Subject", "Objet", "objet", "Matiere", "matiere", "Libelle", "libelle",
    )
    source_url_raw = pick(
        "Url", "url", "Link", "link", "DetailUrl", "detailUrl",
        "DecisionUrl", "HRef", "href",
    )
    pdf_url_raw = pick(
        "PdfUrl", "pdfUrl", "Pdf", "pdf", "PdfLink", "pdfLink",
        "DocumentUrl", "documentUrl",
    )

    # بناء URLs كاملة
    source_url = (
        source_url_raw
        if source_url_raw and source_url_raw.startswith("http")
        else (urljoin(BASE_URL, source_url_raw) if source_url_raw else None)
    )
    pdf_url = (
        pdf_url_raw
        if pdf_url_raw and pdf_url_raw.startswith("http")
        else (urljoin(BASE_URL, pdf_url_raw) if pdf_url_raw else None)
    )

    # استخراج السنة
    year: Optional[int] = None
    if ruling_date:
        m = re.search(r"\b(19|20)\d{2}\b", ruling_date)
        if m:
            year = int(m.group())
    if not year:
        yr_raw = pick("Year", "Annee", "annee", "AnneePrononce")
        if yr_raw:
            m2 = re.search(r"\d{4}", yr_raw)
            if m2:
                year = int(m2.group())

    return {
        "ruling_number": ruling_number,
        "file_number":   file_number,
        "ruling_date":   ruling_date,
        "chamber":       chamber,
        "year":          year,
        "subject":       subject,
        "source_url":    source_url,
        "pdf_url":       pdf_url,
        "metadata":      row,   # الصف الكامل كـ metadata
    }


# ── استجابة DataTables الكاملة ────────────────────────────────────

def parse_response(resp: requests.Response) -> Optional[tuple[list[dict], int]]:
    """
    يُعيد (قائمة القرارات, إجمالي السجلات).
    يتعامل مع:
      - DataTables: {"draw":…, "recordsTotal":…, "data":[…]}
      - قائمة مباشرة: [{…}, …]
      - مُغلَّف: {"results":[…]} أو {"decisions":[…]} أو {"items":[…]}
    """
    if not _is_json(resp):
        log.warning("Response is not JSON (Content-Type: %s)", resp.headers.get("Content-Type"))
        return None

    try:
        data = resp.json()
    except Exception as exc:
        log.error("JSON parse error: %s", exc)
        return None

    if isinstance(data, list):
        rows = data
        total = len(data)
    elif isinstance(data, dict):
        rows = (
            data.get("data") or
            data.get("Data") or
            data.get("results") or
            data.get("Results") or
            data.get("decisions") or
            data.get("Decisions") or
            data.get("items") or
            data.get("Items") or
            []
        )
        total = int(
            data.get("recordsTotal") or
            data.get("RecordsTotal") or
            data.get("total") or
            data.get("Total") or
            len(rows)
        )
    else:
        return None

    if not isinstance(rows, list):
        return None

    return [parse_datatables_row(r) for r in rows], total


# ── محاولة استدعاء API ────────────────────────────────────────────

def try_api(
    session: requests.Session,
    csrf_token: Optional[str],
    page: int,
    limit: int,
    chamber: Optional[str],
    year: Optional[int],
    search: str = "",
) -> Optional[tuple[list[dict], int]]:
    """يجرب نقاط API المحتملة ويُعيد أول استجابة JSON صحيحة."""

    start = (page - 1) * limit
    payload = build_datatables_payload(
        draw=page,
        start=start,
        length=limit,
        chamber=chamber,
        year=year,
        search=search,
        csrf_token=csrf_token,
    )

    post_headers = {
        "Accept": "application/json, text/javascript, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Referer": urljoin(BASE_URL, SEARCH_PAGE),
    }
    if csrf_token:
        post_headers["RequestVerificationToken"] = csrf_token

    for path in API_CANDIDATES:
        log.info("Trying API: POST %s", urljoin(BASE_URL, path))
        resp = _post(session, path, payload, headers=post_headers)
        if not resp:
            continue
        if resp.status_code in (404, 405, 500):
            log.debug("  → %d, skipping", resp.status_code)
            continue
        result = parse_response(resp)
        if result:
            rulings, total = result
            log.info("  → ✓ %d rulings (total: %d)", len(rulings), total)
            return rulings, total
        log.debug("  → response not recognized as DataTables JSON")

    return None


# ── RSS / Atom ────────────────────────────────────────────────────

NS = {
    "atom": "http://www.w3.org/2005/Atom",
    "media": "http://search.yahoo.com/mrss/",
}

def _rss_text(el: Optional[ET.Element]) -> Optional[str]:
    return el.text.strip() if el is not None and el.text else None


def parse_rss(content: str) -> list[dict]:
    """تحليل RSS/Atom وتحويله إلى قرارات."""
    rulings: list[dict] = []
    try:
        root = ET.fromstring(content)
    except ET.ParseError as exc:
        log.error("RSS parse error: %s", exc)
        return rulings

    # RSS 2.0
    items = root.findall(".//item")
    if not items:
        # Atom
        items = root.findall(".//{http://www.w3.org/2005/Atom}entry")

    for item in items:
        def g(tag: str) -> Optional[str]:
            el = item.find(tag)
            return _rss_text(el)

        title   = g("title")   or g("{http://www.w3.org/2005/Atom}title")
        link    = g("link")    or g("{http://www.w3.org/2005/Atom}link")
        pubdate = g("pubDate") or g("{http://www.w3.org/2005/Atom}published")
        desc    = g("description") or g("{http://www.w3.org/2005/Atom}summary")

        # Atom link is an attribute
        if not link:
            link_el = item.find("{http://www.w3.org/2005/Atom}link")
            if link_el is not None:
                link = link_el.get("href")

        # استخراج السنة من التاريخ
        year: Optional[int] = None
        if pubdate:
            m = re.search(r"\b(19|20)\d{2}\b", pubdate)
            if m:
                year = int(m.group())

        ruling = {
            "ruling_number": None,
            "file_number":   None,
            "ruling_date":   pubdate,
            "chamber":       None,
            "year":          year,
            "subject":       title,
            "source_url":    link,
            "pdf_url":       None,
            "metadata":      {"title": title, "description": desc},
        }

        # محاولة استخراج رقم القرار من العنوان
        if title:
            m2 = re.search(r"(?:قرار|حكم|عدد|رقم)\s*[:：]?\s*(\d[\d/]*)", title)
            if m2:
                ruling["ruling_number"] = m2.group(1)

        rulings.append(ruling)

    return rulings


def try_rss(session: requests.Session) -> Optional[list[dict]]:
    """يجرب جميع مسارات RSS المحتملة."""
    for path in RSS_CANDIDATES:
        log.info("Trying RSS: GET %s", urljoin(BASE_URL, path))
        resp = _get(session, path, headers={"Accept": "application/rss+xml, application/xml, text/xml, */*"})
        if not resp:
            continue
        ct = resp.headers.get("Content-Type", "")
        text = resp.text.strip()
        if not (
            "xml" in ct or "rss" in ct or "atom" in ct or
            text.startswith("<?xml") or "<rss" in text or "<feed" in text
        ):
            continue
        rulings = parse_rss(text)
        if rulings:
            log.info("  → ✓ %d items from RSS", len(rulings))
            return rulings
        log.debug("  → RSS found but empty")

    return None


# ── الدالة الرئيسية ───────────────────────────────────────────────

def run(
    page: int = 1,
    limit: int = 20,
    chamber: Optional[str] = None,
    year: Optional[int] = None,
    search: str = "",
    proxy: Optional[str] = None,
    rss_mode: bool = False,
) -> dict:
    session = make_session(proxy)

    # ── 1. اختبار الوصول ─────────────────────────────────────────
    log.info("Connecting to %s…", BASE_URL)
    resp = _get(session, SEARCH_PAGE)
    if not resp:
        return {
            "rulings": [],
            "total": 0,
            "source": None,
            "errors": ["Cannot reach juriscassation.cspj.ma — geo-blocked or down"],
            "geo_blocked": True,
        }
    log.info("Connected ✓ (HTTP %d)", resp.status_code)

    # ── 2. وضع RSS ────────────────────────────────────────────────
    if rss_mode:
        rulings = try_rss(session)
        if rulings:
            return {
                "rulings": rulings[:limit],
                "total": len(rulings),
                "source": "rss",
                "errors": [],
                "geo_blocked": False,
            }
        return {
            "rulings": [],
            "total": 0,
            "source": "rss",
            "errors": ["No RSS feed found or feed is empty"],
            "geo_blocked": False,
        }

    # ── 3. CSRF token ─────────────────────────────────────────────
    csrf_token = get_csrf_token(session)
    time.sleep(random.uniform(0.5, 1.5))

    # ── 4. API مباشر ─────────────────────────────────────────────
    result = try_api(session, csrf_token, page, limit, chamber, year, search)
    if result:
        rulings, total = result
        return {
            "rulings": rulings,
            "total": total,
            "source": "api",
            "errors": [],
            "geo_blocked": False,
        }

    # ── 5. RSS كبديل أخير ────────────────────────────────────────
    log.info("API failed — trying RSS as fallback…")
    rss_rulings = try_rss(session)
    if rss_rulings:
        return {
            "rulings": rss_rulings[:limit],
            "total": len(rss_rulings),
            "source": "rss_fallback",
            "errors": ["API unavailable — data from RSS feed"],
            "geo_blocked": False,
        }

    return {
        "rulings": [],
        "total": 0,
        "source": None,
        "errors": [
            "All API endpoints returned non-JSON responses.",
            "No RSS feed found.",
            "The site may require a Moroccan IP — use --proxy socks5://127.0.0.1:4000",
        ],
        "geo_blocked": False,
    }


# ── نقطة الدخول ──────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser(description="عميل API محكمة النقض المغربية")
    parser.add_argument("--page",    type=int, default=1,  help="رقم الصفحة")
    parser.add_argument("--limit",   type=int, default=20, help="عدد القرارات")
    parser.add_argument("--chamber", type=str, help="الغرفة: civil | criminal | commercial | social | administrative | family")
    parser.add_argument("--year",    type=int, help="السنة")
    parser.add_argument("--search",  type=str, default="", help="نص البحث")
    parser.add_argument("--proxy",   type=str, help="البروكسي (مثال: socks5://127.0.0.1:4000)")
    parser.add_argument("--rss",     action="store_true", help="وضع RSS فقط")
    parser.add_argument("--test",    action="store_true", help="اختبار الاتصال فقط")
    args = parser.parse_args()

    if args.test:
        session = make_session(args.proxy)
        resp = _get(session, SEARCH_PAGE)
        if resp:
            # استخراج عنوان الصفحة
            m = re.search(r"<title>([^<]+)</title>", resp.text, re.I)
            title = m.group(1).strip() if m else "N/A"
            csrf = get_csrf_token(session)
            result: dict = {
                "success":    True,
                "status":     resp.status_code,
                "url":        resp.url,
                "title":      title,
                "csrf_found": csrf is not None,
                "page_size":  len(resp.text),
            }
        else:
            result = {"success": False, "error": "Cannot reach site (geo-blocked or down)"}
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return

    output = run(
        page=args.page,
        limit=args.limit,
        chamber=args.chamber,
        year=args.year,
        search=args.search,
        proxy=args.proxy,
        rss_mode=args.rss,
    )
    print(json.dumps(output, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
