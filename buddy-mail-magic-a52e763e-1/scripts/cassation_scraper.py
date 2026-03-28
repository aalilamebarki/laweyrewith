#!/usr/bin/env python3
"""
═══════════════════════════════════════════════════════════════════
محكمة النقض — كاشط Python (requests + BeautifulSoup)
juriscassation.cspj.ma
═══════════════════════════════════════════════════════════════════

الاستخدام:
  python cassation_scraper.py [خيارات]
  python cassation_scraper.py --chamber civil --year 2024 --limit 50
  python cassation_scraper.py --page 1 --limit 20 --proxy socks5://127.0.0.1:4000

المخرجات: JSON إلى stdout  |  التقدم/الأخطاء إلى stderr

متطلبات:
  pip install requests beautifulsoup4 lxml
"""

import argparse
import json
import logging
import re
import sys
import time
import random
from datetime import datetime
from typing import Optional
from urllib.parse import urljoin, urlencode, urlparse

import requests
from bs4 import BeautifulSoup

# ── إعدادات عامة ─────────────────────────────────────────────────

BASE_URL = "https://juriscassation.cspj.ma"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "ar,fr;q=0.8,en;q=0.6",
    "Accept-Encoding": "gzip, deflate, br",
    "Connection": "keep-alive",
    "DNT": "1",
}

JSON_HEADERS = {
    **HEADERS,
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "X-Requested-With": "XMLHttpRequest",
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
}

TIMEOUT = 30

# الغرف بالعربية وترجمتها
CHAMBER_MAP = {
    "مدني": "civil",     "المدنية": "civil",    "مدنية": "civil",
    "جنائي": "criminal", "الجنائية": "criminal", "جنائية": "criminal",
    "تجاري": "commercial","التجارية": "commercial","تجارية": "commercial",
    "اجتماعي": "social", "الاجتماعية": "social", "اجتماعية": "social",
    "إداري": "administrative","الإدارية": "administrative","إدارية": "administrative",
    "أسري": "family",    "الأسرة": "family",
}

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%H:%M:%S",
    stream=sys.stderr,
)
log = logging.getLogger("cassation")


# ── دوال مساعدة ──────────────────────────────────────────────────

def human_delay(min_s: float = 0.8, max_s: float = 2.5) -> None:
    time.sleep(random.uniform(min_s, max_s))


def detect_chamber(text: str) -> Optional[str]:
    for ar, en in CHAMBER_MAP.items():
        if ar in text:
            return en
    return None


def extract_year(text: str) -> Optional[int]:
    m = re.search(r"\b(19|20)\d{2}\b", text)
    return int(m.group()) if m else None


def extract_date(text: str) -> Optional[str]:
    m = re.search(r"(\d{1,2})[/\-\.](\d{1,2})[/\-\.](\d{4})", text)
    if m:
        d, mo, y = m.groups()
        return f"{y}-{mo.zfill(2)}-{d.zfill(2)}"
    m = re.search(r"(\d{4})[/\-\.](\d{1,2})[/\-\.](\d{1,2})", text)
    if m:
        y, mo, d = m.groups()
        return f"{y}-{mo.zfill(2)}-{d.zfill(2)}"
    return None


def make_session(proxy: Optional[str] = None) -> requests.Session:
    session = requests.Session()
    session.headers.update(HEADERS)
    if proxy:
        session.proxies = {"http": proxy, "https": proxy}
        log.info(f"Using proxy: {proxy}")
    # retry adapter
    adapter = requests.adapters.HTTPAdapter(max_retries=3)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    return session


def safe_get(session: requests.Session, url: str, **kwargs) -> Optional[requests.Response]:
    for attempt in range(3):
        try:
            resp = session.get(url, timeout=TIMEOUT, **kwargs)
            resp.raise_for_status()
            return resp
        except requests.exceptions.ConnectionError as e:
            log.error(f"Connection error (attempt {attempt+1}/3): {e}")
            if "timed out" in str(e).lower() or attempt == 2:
                return None
            human_delay(2, 5)
        except requests.exceptions.Timeout:
            log.warning(f"Timeout (attempt {attempt+1}/3) for {url}")
            human_delay(3, 7)
        except requests.exceptions.RequestException as e:
            log.error(f"Request error: {e}")
            return None
    return None


def safe_post(session: requests.Session, url: str, data: dict, **kwargs) -> Optional[requests.Response]:
    for attempt in range(3):
        try:
            resp = session.post(url, data=data, timeout=TIMEOUT, **kwargs)
            resp.raise_for_status()
            return resp
        except requests.exceptions.RequestException as e:
            log.warning(f"POST error (attempt {attempt+1}/3): {e}")
            if attempt < 2:
                human_delay(2, 5)
    return None


# ── محاولة 1: JSON API ────────────────────────────────────────────

SEARCH_API_CANDIDATES = [
    "/ar/Arret/SearchArretsApi",
    "/ar/Home/SearchArretsApi",
    "/ar/Arret/ArretsApi",
    "/api/arrets/search",
    "/ar/Arret/GetArrets",
]

def try_json_api(
    session: requests.Session,
    page: int = 1,
    limit: int = 20,
    chamber: Optional[str] = None,
    year: Optional[int] = None,
) -> Optional[list[dict]]:
    """محاولة جلب القرارات عبر JSON API."""
    payload: dict = {
        "page": page,
        "pageSize": limit,
        "draw": page,
        "start": (page - 1) * limit,
        "length": limit,
    }
    if chamber:
        payload["chambre"] = chamber
    if year:
        payload["annee"] = year

    for path in SEARCH_API_CANDIDATES:
        url = urljoin(BASE_URL, path)
        log.info(f"Trying JSON API: {url}")
        try:
            resp = session.post(url, data=payload, headers=JSON_HEADERS, timeout=TIMEOUT)
            if resp.status_code in (404, 405):
                continue
            resp.raise_for_status()
            ct = resp.headers.get("Content-Type", "")
            if "json" not in ct and not resp.text.strip().startswith(("{", "[")):
                continue
            data = resp.json()
            # DataTables format
            if isinstance(data, dict) and "data" in data:
                return data["data"]
            if isinstance(data, list):
                return data
        except Exception as e:
            log.debug(f"API attempt {path} failed: {e}")

    return None


# ── محاولة 2: HTML scraping ───────────────────────────────────────

SEARCH_PAGE_CANDIDATES = [
    "/ar/Arret/SearchArrets",
    "/ar/Arret/ArretsListe",
    "/ar/Arret/Index",
    "/ar/Home/Index",
    "/ar/Arret",
    "/",
]

def find_search_page(session: requests.Session) -> Optional[tuple[str, BeautifulSoup]]:
    """العثور على صفحة البحث."""
    for path in SEARCH_PAGE_CANDIDATES:
        url = urljoin(BASE_URL, path)
        log.info(f"Trying search page: {url}")
        resp = safe_get(session, url)
        if not resp:
            continue
        soup = BeautifulSoup(resp.text, "lxml")
        # Check if it looks like a useful page (has ruling links or a form)
        has_links = bool(soup.select("a[href*='Arret'], a[href*='arret'], a[href*='decision']"))
        has_form = bool(soup.find("form"))
        has_table = bool(soup.find("table"))
        if has_links or has_form or has_table:
            return url, soup
    return None


def extract_ruling_links_from_soup(soup: BeautifulSoup) -> list[str]:
    """استخراج روابط القرارات من HTML."""
    links = []
    RULING_PATTERNS = [
        "ArretsDetails", "ArretDetails", "Details", "decision", "Decision",
        "ruling", "Ruling", "id=", "qarar", "Qarar",
    ]
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if any(p in href for p in RULING_PATTERNS):
            full = href if href.startswith("http") else urljoin(BASE_URL, href)
            if BASE_URL in full and full not in links:
                links.append(full)
    return links


def get_next_page_url(soup: BeautifulSoup, current_url: str) -> Optional[str]:
    """الحصول على رابط الصفحة التالية."""
    # Try rel="next"
    next_tag = soup.find("a", rel="next")
    if next_tag and next_tag.get("href"):
        return urljoin(current_url, next_tag["href"])

    # Try aria-label="Next" or common Arabic/French text
    next_texts = {"التالي", "السابق →", "التالي ←", "Next", "»", "›", "Suivant", ">"}
    for a in soup.find_all("a"):
        text = (a.get_text() or "").strip()
        if text in next_texts and a.get("href"):
            href = a["href"]
            if href not in ("#", "javascript:void(0)"):
                return urljoin(current_url, href)

    # Try pagination li.active + next sibling
    active = soup.select_one(".pagination .active")
    if active:
        nxt = active.find_next_sibling("li")
        if nxt:
            a = nxt.find("a")
            if a and a.get("href"):
                return urljoin(current_url, a["href"])

    # Try ?page= parameter increment
    parsed = urlparse(current_url)
    params = dict(p.split("=", 1) for p in parsed.query.split("&") if "=" in p)
    if "page" in params:
        try:
            next_page = int(params["page"]) + 1
            params["page"] = str(next_page)
            qs = "&".join(f"{k}={v}" for k, v in params.items())
            return f"{parsed.scheme}://{parsed.netloc}{parsed.path}?{qs}"
        except ValueError:
            pass

    return None


def parse_ruling_from_detail(
    soup: BeautifulSoup, url: str
) -> dict:
    """استخراج بيانات قرار من صفحة التفاصيل."""
    ruling: dict = {
        "source_url": url,
        "pdf_url": None,
        "ruling_number": None,
        "file_number": None,
        "ruling_date": None,
        "chamber": None,
        "year": None,
        "subject": None,
        "metadata": {},
    }

    # All visible text
    all_text = soup.get_text(separator=" ", strip=True)

    # PDF link
    pdf_link = soup.find("a", href=re.compile(r"\.pdf", re.I))
    if pdf_link:
        href = pdf_link["href"]
        ruling["pdf_url"] = href if href.startswith("http") else urljoin(BASE_URL, href)

    # Extract metadata from table or definition list
    for table in soup.find_all("table"):
        for row in table.find_all("tr"):
            cells = row.find_all(["td", "th"])
            if len(cells) >= 2:
                key = cells[0].get_text(strip=True)
                val = cells[1].get_text(strip=True)
                if key and val:
                    ruling["metadata"][key] = val

    for dt, dd in zip(soup.find_all("dt"), soup.find_all("dd")):
        key = dt.get_text(strip=True)
        val = dd.get_text(strip=True)
        if key and val:
            ruling["metadata"][key] = val

    # Try to fill fields from metadata
    meta = ruling["metadata"]
    for k, v in meta.items():
        k_lower = k.lower()
        if any(w in k_lower for w in ["رقم القرار", "ruling number", "numéro", "رقم"]):
            if not ruling["ruling_number"]:
                ruling["ruling_number"] = v
        elif any(w in k_lower for w in ["رقم الملف", "file number", "dossier"]):
            if not ruling["file_number"]:
                ruling["file_number"] = v
        elif any(w in k_lower for w in ["تاريخ", "date"]):
            if not ruling["ruling_date"]:
                ruling["ruling_date"] = extract_date(v) or v
        elif any(w in k_lower for w in ["غرفة", "chambre", "chamber"]):
            if not ruling["chamber"]:
                ruling["chamber"] = detect_chamber(v) or v
        elif any(w in k_lower for w in ["موضوع", "objet", "subject"]):
            if not ruling["subject"]:
                ruling["subject"] = v

    # Fallback: regex from full text
    if not ruling["ruling_number"]:
        m = re.search(r"(?:قرار|حكم)\s*(?:عدد|رقم)?\s*[:：]?\s*(\d[\d/]*)", all_text)
        if not m:
            m = re.search(r"(?:رقم|عدد)\s*[:：]?\s*(\d[\d/]*)", all_text)
        if m:
            ruling["ruling_number"] = m.group(1)

    if not ruling["file_number"]:
        m = re.search(r"(?:ملف|dossier)\s*(?:رقم|عدد|n°?)?\s*[:：]?\s*(\d[\d/\-]*)", all_text, re.I)
        if m:
            ruling["file_number"] = m.group(1)

    if not ruling["ruling_date"]:
        ruling["ruling_date"] = extract_date(all_text)

    if not ruling["chamber"]:
        ruling["chamber"] = detect_chamber(all_text)

    if not ruling["year"]:
        if ruling["ruling_date"]:
            m = re.match(r"(\d{4})", ruling["ruling_date"])
            if m:
                ruling["year"] = int(m.group(1))
        if not ruling["year"]:
            ruling["year"] = extract_year(all_text)

    return ruling


def parse_ruling_from_list_item(element, base_url: str) -> Optional[dict]:
    """استخراج بيانات أولية من عنصر في قائمة النتائج."""
    text = element.get_text(separator=" ", strip=True)
    link = element.find("a", href=True)
    if not link:
        return None
    href = link["href"]
    url = href if href.startswith("http") else urljoin(base_url, href)

    ruling: dict = {
        "source_url": url,
        "pdf_url": None,
        "ruling_number": None,
        "file_number": None,
        "ruling_date": extract_date(text),
        "chamber": detect_chamber(text),
        "year": extract_year(text),
        "subject": None,
        "metadata": {},
    }

    m = re.search(r"(?:رقم|عدد|قرار)\s*[:：]?\s*(\d[\d/]*)", text)
    if m:
        ruling["ruling_number"] = m.group(1)

    return ruling


def scrape_listing_page(
    session: requests.Session,
    url: str,
    limit: int = 20,
) -> tuple[list[dict], Optional[str]]:
    """جلب قائمة القرارات من صفحة واحدة."""
    resp = safe_get(session, url)
    if not resp:
        return [], None

    soup = BeautifulSoup(resp.text, "lxml")
    rulings = []

    # Strategy 1: table rows
    tables = soup.find_all("table")
    for table in tables:
        rows = table.find_all("tr")
        for row in rows[1:]:  # skip header
            if len(rulings) >= limit:
                break
            r = parse_ruling_from_list_item(row, url)
            if r:
                rulings.append(r)

    # Strategy 2: list items / cards
    if not rulings:
        for el in soup.select(".card, .ruling-item, .arret-item, .decision-item, li"):
            if len(rulings) >= limit:
                break
            r = parse_ruling_from_list_item(el, url)
            if r:
                rulings.append(r)

    # Strategy 3: all ruling links directly
    if not rulings:
        links = extract_ruling_links_from_soup(soup)
        for link in links[:limit]:
            rulings.append({
                "source_url": link,
                "pdf_url": None,
                "ruling_number": None,
                "file_number": None,
                "ruling_date": None,
                "chamber": None,
                "year": None,
                "subject": None,
                "metadata": {},
            })

    next_url = get_next_page_url(soup, url)
    return rulings, next_url


def enrich_ruling(session: requests.Session, ruling: dict) -> dict:
    """جلب صفحة تفاصيل القرار لإكمال البيانات."""
    url = ruling["source_url"]
    resp = safe_get(session, url)
    if not resp:
        log.warning(f"Could not fetch detail page: {url}")
        return ruling

    soup = BeautifulSoup(resp.text, "lxml")
    enriched = parse_ruling_from_detail(soup, url)

    # Merge: prefer enriched data but keep existing non-null values
    for key in ["ruling_number", "file_number", "ruling_date", "chamber", "year", "subject", "pdf_url"]:
        if enriched.get(key) and not ruling.get(key):
            ruling[key] = enriched[key]
        elif enriched.get(key):
            ruling[key] = enriched[key]

    ruling["metadata"].update(enriched.get("metadata", {}))
    return ruling


# ── محاولة 3: Search form submit ─────────────────────────────────

def try_search_form(
    session: requests.Session,
    soup: BeautifulSoup,
    page_url: str,
    chamber: Optional[str] = None,
    year: Optional[int] = None,
    page: int = 1,
) -> Optional[list[str]]:
    """إرسال نموذج البحث والحصول على روابط."""
    form = soup.find("form")
    if not form:
        return None

    action = form.get("action", page_url)
    action_url = action if action.startswith("http") else urljoin(page_url, action)
    method = form.get("method", "get").lower()

    form_data: dict = {}
    for inp in form.find_all(["input", "select", "textarea"]):
        name = inp.get("name")
        if not name:
            continue
        if inp.name == "input":
            itype = inp.get("type", "text").lower()
            if itype in ("submit", "button", "image", "reset"):
                continue
            form_data[name] = inp.get("value", "")
        elif inp.name == "select":
            selected = inp.find("option", selected=True)
            form_data[name] = selected["value"] if selected else ""

    # Fill in search parameters
    if chamber:
        for key in form_data:
            if "chambre" in key.lower() or "غرفة" in key:
                form_data[key] = chamber
    if year:
        for key in form_data:
            if "annee" in key.lower() or "سنة" in key or "year" in key.lower():
                form_data[key] = str(year)
    if page > 1:
        for key in form_data:
            if "page" in key.lower():
                form_data[key] = str(page)

    log.info(f"Submitting form: {action_url} [{method}]")
    if method == "post":
        resp = safe_post(session, action_url, form_data)
    else:
        qs = urlencode(form_data)
        resp = safe_get(session, f"{action_url}?{qs}")

    if not resp:
        return None

    soup2 = BeautifulSoup(resp.text, "lxml")
    return extract_ruling_links_from_soup(soup2)


# ── الدالة الرئيسية للجلب ────────────────────────────────────────

def scrape(
    page: int = 1,
    limit: int = 20,
    chamber: Optional[str] = None,
    year: Optional[int] = None,
    enrich: bool = True,
    proxy: Optional[str] = None,
    max_pages: int = 10,
) -> dict:
    """
    الدالة الرئيسية.
    تُعيد: { rulings: [...], total: int, pages_scraped: int, errors: [...] }
    """
    session = make_session(proxy)
    rulings: list[dict] = []
    errors: list[str] = []
    pages_scraped = 0

    # ── 1. محاولة الـ home page أولاً للحصول على cookies ────
    log.info("Loading home page...")
    home_resp = safe_get(session, BASE_URL)
    if not home_resp:
        return {
            "rulings": [],
            "total": 0,
            "pages_scraped": 0,
            "errors": ["Cannot reach juriscassation.cspj.ma — site may be geo-blocked or down"],
            "geo_blocked": True,
        }

    home_soup = BeautifulSoup(home_resp.text, "lxml")
    log.info(f"Home page title: {home_soup.title.string if home_soup.title else 'N/A'}")
    human_delay(1, 2)

    # ── 2. محاولة JSON API ────────────────────────────────────
    log.info("Attempting JSON API...")
    api_results = try_json_api(session, page=page, limit=limit, chamber=chamber, year=year)

    if api_results:
        log.info(f"JSON API returned {len(api_results)} items")
        for item in api_results[:limit]:
            ruling = {
                "source_url": item.get("url") or item.get("Url") or item.get("sourceUrl", ""),
                "pdf_url": item.get("pdfUrl") or item.get("pdf") or item.get("urlPdf"),
                "ruling_number": (
                    item.get("rulingNumber") or item.get("NumeroArret") or
                    item.get("numeroArret") or item.get("numero")
                ),
                "file_number": (
                    item.get("fileNumber") or item.get("NumeroDossier") or
                    item.get("numeroDossier") or item.get("dossier")
                ),
                "ruling_date": (
                    item.get("rulingDate") or item.get("DateArret") or
                    item.get("dateArret") or item.get("date")
                ),
                "chamber": (
                    detect_chamber(item.get("chambre", "") or item.get("chamber", "") or "") or
                    item.get("chambre") or item.get("chamber")
                ),
                "year": item.get("year") or item.get("annee") or item.get("Annee"),
                "subject": item.get("subject") or item.get("objet") or item.get("Objet"),
                "metadata": {k: v for k, v in item.items()},
            }
            if ruling["source_url"]:
                rulings.append(ruling)
        pages_scraped = 1

    # ── 3. HTML Scraping إذا فشل API ─────────────────────────
    if not rulings:
        log.info("JSON API failed, falling back to HTML scraping...")

        search_page = find_search_page(session)
        if not search_page:
            errors.append("Could not find any accessible search/listing page")
            return {"rulings": [], "total": 0, "pages_scraped": 0, "errors": errors, "geo_blocked": False}

        current_url, current_soup = search_page

        # محاولة نموذج البحث
        form_links = try_search_form(session, current_soup, current_url, chamber, year, page)
        if form_links:
            log.info(f"Form search returned {len(form_links)} links")
            current_url = form_links[0] if len(form_links) == 1 else current_url
            human_delay(1, 2)

        # جلب الصفحات
        remaining = limit
        current_listing_url = current_url

        # Navigate to the correct starting page
        if page > 1:
            params = {"page": str(page)}
            if chamber:
                params["chambre"] = chamber
            if year:
                params["annee"] = str(year)
            current_listing_url = f"{current_url}?{urlencode(params)}"

        for _ in range(max_pages):
            if remaining <= 0:
                break

            log.info(f"Scraping listing page: {current_listing_url}")
            page_rulings, next_url = scrape_listing_page(session, current_listing_url, remaining)

            if not page_rulings:
                break

            rulings.extend(page_rulings[:remaining])
            remaining -= len(page_rulings)
            pages_scraped += 1

            if not next_url or remaining <= 0:
                break

            human_delay(1.5, 3)
            current_listing_url = next_url

    # ── 4. إثراء البيانات من صفحات التفاصيل ─────────────────
    if enrich and rulings:
        log.info(f"Enriching {len(rulings)} rulings from detail pages...")
        enriched: list[dict] = []
        for i, ruling in enumerate(rulings):
            if ruling.get("source_url"):
                log.info(f"  [{i+1}/{len(rulings)}] {ruling['source_url']}")
                human_delay(0.8, 2.0)
                try:
                    ruling = enrich_ruling(session, ruling)
                except Exception as e:
                    errors.append(f"{ruling['source_url']}: {e}")
            enriched.append(ruling)
        rulings = enriched

    log.info(f"Done: {len(rulings)} rulings collected, {len(errors)} errors, {pages_scraped} pages")

    return {
        "rulings": rulings,
        "total": len(rulings),
        "pages_scraped": pages_scraped,
        "errors": errors,
        "geo_blocked": False,
    }


# ── نقطة الدخول ──────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="كاشط محكمة النقض المغربية")
    parser.add_argument("--page", type=int, default=1, help="رقم الصفحة (افتراضي: 1)")
    parser.add_argument("--limit", type=int, default=20, help="عدد القرارات (افتراضي: 20)")
    parser.add_argument("--chamber", type=str, help="الغرفة: civil/criminal/commercial/social/administrative")
    parser.add_argument("--year", type=int, help="السنة (مثال: 2024)")
    parser.add_argument("--proxy", type=str, help="البروكسي (مثال: socks5://127.0.0.1:4000)")
    parser.add_argument("--no-enrich", action="store_true", help="عدم جلب صفحات التفاصيل")
    parser.add_argument("--max-pages", type=int, default=5, help="أقصى عدد للصفحات")
    parser.add_argument("--test", action="store_true", help="اختبار الاتصال فقط")
    args = parser.parse_args()

    if args.test:
        session = make_session(args.proxy)
        resp = safe_get(session, BASE_URL)
        if resp:
            soup = BeautifulSoup(resp.text, "lxml")
            title = soup.title.string if soup.title else "N/A"
            links = extract_ruling_links_from_soup(soup)
            result = {"success": True, "title": title, "links_found": len(links)}
        else:
            result = {"success": False, "error": "Cannot reach site (geo-blocked or down)"}
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return

    result = scrape(
        page=args.page,
        limit=args.limit,
        chamber=args.chamber,
        year=args.year,
        enrich=not args.no_enrich,
        proxy=args.proxy,
        max_pages=args.max_pages,
    )

    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
